import type { Plugin, Hooks } from '@opencode-ai/plugin'
import type { Part } from '@opencode-ai/sdk'
import type { V2Mention, V2Plugin, V2PluginContext, V2PromptInput } from './v2/types'
import { findProjectDir, loadConfig } from './config'
import { createModeStore, memoryStorage } from './state'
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
  const projectDir = () => findProjectDir(input?.directory, input?.worktree)
  const readConfig = () => loadConfig({ projectDir: projectDir() }).config
  logConfigOnce(projectDir())

  const modes = createModeStore(memoryStorage())
  const registered = new Set<string>()

  const hooks: Hooks = {
    config: async (opencodeConfig) => {
      const config = readConfig()
      opencodeConfig.command ??= {}
      for (const name of modeCommands(config)) {
        opencodeConfig.command[name] = { template: '', description: MODE_DESCRIPTION }
        registered.add(name)
      }
      for (const command of promptCommands(config)) {
        opencodeConfig.command[command.name] = { template: '', description: command.description }
        registered.add(command.name)
      }
    },

    'experimental.chat.system.transform': async (event, output) => {
      const config = readConfig()
      if (!config.enabled || !config.features.caveman || !event.sessionID) return
      const mode = await modes.get(event.sessionID, config.defaultMode)
      if (mode !== 'off') output.system.push(getCavemanSystemInstruction(mode))
    },

    'command.execute.before': async (event, output) => {
      const config = readConfig()
      const args = event.arguments.trim()
      const text: { text: string; synthetic?: boolean }[] = []

      if (modeCommands(config).includes(event.command)) {
        const result = runModeCommand(args, await modes.get(event.sessionID, config.defaultMode))
        if (result.mode) await modes.set(event.sessionID, result.mode)
        text.push({ text: result.message })
      } else {
        const command = promptCommands(config).find((item) => item.name === event.command)
        if (!command) {
          // Returning would send the bare arguments to the model.
          if (registered.has(event.command)) throw new Error(`/${event.command} is disabled in caveman.json`)
          return
        }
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
/**
 * Shows only `/command args` to the user and attaches the instructions as a skill.
 *
 * The TUI sends attachment mentions as offsets into the full `/command args`
 * line; other clients may count from the start of the arguments. Keep whichever
 * matches the text.
 */
export function commandPrompt(name: string, skillID: string, prompt: V2PromptInput): V2PromptInput {
  const text = visibleText(name, (prompt.text ?? '').trimEnd())
  const prefix = `/${name} `.length

  const align = <T extends { mention?: V2Mention }>(items: T[]): T[] =>
    items.map((item) => {
      const { mention } = item
      if (!mention) return item
      const offset = [0, prefix].find((n) => text.slice(mention.start + n, mention.end + n) === mention.text)
      if (offset === undefined) return { ...item, mention: undefined }
      return { ...item, mention: { ...mention, start: mention.start + offset, end: mention.end + offset } }
    })

  return {
    ...prompt,
    text,
    ...(prompt.files && { files: align(prompt.files) }),
    ...(prompt.agents && { agents: align(prompt.agents) }),
    skills: [...align(prompt.skills ?? []), { id: skillID }],
  }
}

const cavemanV2: V2Plugin = {
  id: 'caveman',

  async setup(ctx: V2PluginContext) {
    const projectDir = () => findProjectDir(ctx.location?.directory, ctx.location?.project?.directory)
    const readConfig = () => loadConfig({ projectDir: projectDir() }).config
    logConfigOnce(projectDir())

    const modes = createModeStore(ctx.storage)
    const config = readConfig()

    await ctx.session.hook('context', async (event) => {
      const live = readConfig()
      if (!live.enabled || !live.features.caveman) return
      const mode = await modes.get(event.sessionID, live.defaultMode)
      if (mode !== 'off') event.system.push({ type: 'text', text: getCavemanSystemInstruction(mode) })
    })

    await ctx.skill.transform((editor) => {
      for (const command of promptCommands(config)) {
        editor.add({
          id: command.skillID,
          name: command.name,
          description: command.description,
          // Only the commands load these, so do not spend context advertising them.
          autoinvoke: false,
          path: `skill://${command.skillID}/SKILL.md`,
          content: command.instruction,
        })
      }
    })

    // Commands stay registered until the plugin reloads, so each run checks
    // whether caveman.json has disabled it since.
    await ctx.command.transform((editor) => {
      for (const name of modeCommands(config)) {
        editor.add({
          name,
          description: MODE_DESCRIPTION,
          execute: async ({ sessionID, prompt }) => {
            const live = readConfig()
            if (!modeCommands(live).includes(name)) throw new Error(`/${name} is disabled in caveman.json`)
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
      for (const { name, skillID, description } of promptCommands(config)) {
        editor.add({
          name,
          description,
          execute: async ({ sessionID, prompt, delivery }) => {
            if (!promptCommands(readConfig()).some((command) => command.name === name)) {
              throw new Error(`/${name} is disabled in caveman.json`)
            }
            await ctx.session.prompt({ ...commandPrompt(name, skillID, prompt), sessionID, delivery })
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
