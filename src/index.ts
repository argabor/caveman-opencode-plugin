import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import type { Plugin, Hooks } from '@opencode-ai/plugin'
import type { Part } from '@opencode-ai/sdk'
import type { V2Mention, V2Plugin, V2PluginContext, V2PromptInput } from './v2/types'
import { loadConfig } from './config'
import { createModeStore } from './state'
import { getCavemanSystemInstruction } from './skills/caveman'
import { MODE_DESCRIPTION, modeCommands, promptCommands, runModeCommand, visibleText } from './commands'

let configLogged = false

function logConfigOnce(projectDir?: string): void {
  if (configLogged) return
  configLogged = true
  const { config, report } = loadConfig({ projectDir })
  console.log(`[caveman] config: project=${report.project} (${report.projectPath}), global=${report.global} (${report.globalPath}), defaultMode=${config.defaultMode}`)
  for (const warning of report.warnings) {
    console.log(`[caveman] warning: ${warning}`)
  }
}

// ---------------------------------------------------------------------------
// V1 implementation - used by OpenCode 1.x (>= 1.18.29, which supports the
// object entrypoint).
// ---------------------------------------------------------------------------
const cavemanV1: Plugin = async (input) => {
  const projectDir = input?.directory
  logConfigOnce(projectDir)

  const { config } = loadConfig({ projectDir })
  const modes = createModeStore()

  const hooks: Hooks = {
    config: async (opencodeConfig) => {
      opencodeConfig.command ??= {}
      for (const name of modeCommands(config)) {
        opencodeConfig.command[name] = { template: '', description: MODE_DESCRIPTION }
      }
      for (const command of promptCommands(config)) {
        opencodeConfig.command[command.name] = { template: '', description: command.description }
      }
    },

    'experimental.chat.system.transform': async (event, output) => {
      if (!config.enabled || !config.features.caveman || !event.sessionID) return
      const mode = await modes.get(event.sessionID, config.defaultMode)
      if (mode !== 'off') output.system.push(getCavemanSystemInstruction(mode))
    },

    'command.execute.before': async (event, output) => {
      const args = event.arguments.trim()
      const text: { text: string; synthetic?: boolean }[] = []

      if (modeCommands(config).includes(event.command)) {
        const result = runModeCommand(args, await modes.get(event.sessionID, config.defaultMode))
        if (result.mode) await modes.set(event.sessionID, result.mode)
        text.push({ text: result.message })
      } else {
        const command = promptCommands(config).find((item) => item.name === event.command)
        if (!command) return
        // Synthetic parts reach the model but are hidden from the transcript.
        text.push({ text: visibleText(command.name, args) }, { text: command.instruction, synthetic: true })
      }

      // V1 keeps using its own array, so edit it in place; replacing
      // `output.parts` has no effect. Keep attached files.
      const attachments = output.parts.filter((part) => part.type !== 'text')
      output.parts.splice(0, output.parts.length, ...text.map((part) => ({ type: 'text', ...part }) as Part), ...attachments)
    },
  }

  return hooks
}

// ---------------------------------------------------------------------------
// V2 implementation - used by OpenCode 2.x. V1 plugin hooks do not run in V2.
// ---------------------------------------------------------------------------
const moduleDir = dirname(fileURLToPath(import.meta.url))

/** Attachment mentions are offsets into the text, which gains a `/command ` prefix. */
function shiftMentions<T extends { mention?: V2Mention }>(items: T[] | undefined, offset: number): T[] | undefined {
  return items?.map((item) =>
    item.mention
      ? { ...item, mention: { ...item.mention, start: item.mention.start + offset, end: item.mention.end + offset } }
      : item,
  )
}

/** Shows only `/command args` to the user and attaches the instructions as a skill. */
export function commandPrompt(name: string, prompt: V2PromptInput): V2PromptInput {
  const raw = prompt.text ?? ''
  const args = raw.trim()
  const offset = `/${name} `.length - (raw.length - raw.trimStart().length)
  return {
    ...prompt,
    text: visibleText(name, args),
    ...(prompt.files && { files: shiftMentions(prompt.files, offset) }),
    ...(prompt.agents && { agents: shiftMentions(prompt.agents, offset) }),
    skills: [...(shiftMentions(prompt.skills, offset) ?? []), { id: name }],
  }
}

const cavemanV2: V2Plugin = {
  id: 'caveman',

  async setup(ctx: V2PluginContext) {
    const projectDir = ctx.location?.directory
    logConfigOnce(projectDir)

    const { config } = loadConfig({ projectDir })
    const modes = createModeStore(ctx.storage)
    const commands = promptCommands(config)

    await ctx.session.hook('context', async (event) => {
      const { config: live } = loadConfig({ projectDir })
      if (!live.enabled || !live.features.caveman) return
      const mode = await modes.get(event.sessionID, live.defaultMode)
      if (mode !== 'off') event.system.push({ type: 'text', text: getCavemanSystemInstruction(mode) })
    })

    await ctx.skill.transform((editor) => {
      for (const command of commands) {
        editor.add({
          id: command.name,
          name: command.name,
          description: command.description,
          // Only the commands load these, so do not spend context advertising them.
          autoinvoke: false,
          path: join(moduleDir, `${command.name}.md`),
          content: command.instruction,
        })
      }
    })

    await ctx.command.transform((editor) => {
      for (const name of modeCommands(config)) {
        editor.add({
          name,
          description: MODE_DESCRIPTION,
          execute: async ({ sessionID, prompt }) => {
            const { config: live } = loadConfig({ projectDir })
            const result = runModeCommand(prompt.text ?? '', await modes.get(sessionID, live.defaultMode))
            if (result.mode) await modes.set(sessionID, result.mode)
            // Confirm in the transcript without starting a model turn.
            await ctx.session.synthetic({
              sessionID,
              text: result.mode === 'off' ? `${result.message}. Respond in normal style from here on.` : result.message,
              description: result.message,
              resume: false,
            })
          },
        })
      }
      for (const command of commands) {
        editor.add({
          name: command.name,
          description: command.description,
          execute: async ({ sessionID, prompt, delivery }) => {
            await ctx.session.prompt({ ...commandPrompt(command.name, prompt), sessionID, delivery })
          },
        })
      }
    })
  },
}

// ---------------------------------------------------------------------------
// Dual-generation default export.
//   V1 calls `server()`; V2 reads `id` + `setup()` and ignores `server()`.
// ---------------------------------------------------------------------------
export default {
  ...cavemanV2,
  server: cavemanV1,
}
