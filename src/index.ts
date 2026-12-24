// Types only: the host provides the plugin context, so nothing is needed at runtime.
import type { Plugin, Skill } from '@opencode/plugin'
import type { CommandInvocation } from '@opencode/plugin/promise/command'
import { findProjectDir, loadConfig } from './config'
import { createModeStore } from './state'
import { getCavemanSystemInstruction } from './skills/caveman'
import { MODE_DESCRIPTION, isStopPhrase, modeCommands, promptCommands, runModeCommand, visibleText } from './commands'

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

type Prompt = CommandInvocation['prompt']
type Mention = NonNullable<NonNullable<Prompt['files']>[number]['mention']>

/**
 * Shows only `/command args` to the user and attaches the instructions as a skill.
 *
 * The TUI sends attachment mentions as offsets into the full `/command args`
 * line; other clients may count from the start of the arguments. Keep whichever
 * matches the text.
 */
export function commandPrompt(name: string, skillID: string, prompt: Prompt): Prompt {
  const text = visibleText(name, (prompt.text ?? '').trimEnd())
  const prefix = `/${name} `.length

  const align = <T extends { readonly mention?: Mention }>(items: readonly T[]): T[] =>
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
    skills: [...align(prompt.skills ?? []), { id: skillID as Skill.ID }],
  }
}

const plugin: Plugin.Plugin = {
  id: 'caveman',

  async setup(ctx) {
    const projectDir = () => findProjectDir(ctx.location.directory, ctx.location.project.directory)
    const readConfig = () => loadConfig({ projectDir: projectDir() }).config
    logConfigOnce(projectDir())

    const modes = createModeStore(ctx.storage)
    const config = readConfig()

    await ctx.session.hook('prompt', async (event) => {
      if (!isStopPhrase(event.prompt.text)) return
      const live = readConfig()
      if (modeCommands(live).length === 0) return
      if ((await modes.get(event.sessionID, live.defaultMode)) !== 'off') await modes.set(event.sessionID, 'off')
    })

    await ctx.session.hook('context', async (event) => {
      const live = readConfig()
      if (!live.enabled || !live.features.caveman) return
      const mode = await modes.get(event.sessionID, live.defaultMode)
      if (mode !== 'off') event.system.push({ type: 'text', text: getCavemanSystemInstruction(mode) })
    })

    await ctx.skill.transform((editor) => {
      for (const command of promptCommands(config)) {
        editor.add({
          id: command.skillID as Skill.ID,
          name: command.name as Skill.Name,
          description: command.description,
          // Only the commands load these, so do not spend context advertising them.
          autoinvoke: false,
          path: `skill://${command.skillID}/SKILL.md` as Skill.Info['path'],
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

export default plugin
