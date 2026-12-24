import { CAVEMAN_MODES, isCavemanMode } from './config'
import type { CavemanConfig, CavemanFeatures, CavemanMode } from './config'
import { COMMIT_INSTRUCTION } from './skills/commit'
import { REVIEW_INSTRUCTION } from './skills/review'

/** A command that runs the model with hidden instructions. */
export interface PromptCommand {
  name: string
  /** Differs from `name` so an installed skill named like the command cannot replace it. */
  skillID: string
  feature: keyof CavemanFeatures
  description: string
  instruction: string
}

export const MODE_COMMANDS = ['caveman', 'caveman-mode']
export const MODE_DESCRIPTION = `Switch caveman mode (${CAVEMAN_MODES.join(', ')})`

const PROMPT_COMMANDS: PromptCommand[] = [
  {
    name: 'caveman-commit',
    skillID: 'caveman-plugin-commit',
    feature: 'commit',
    description: 'Write a terse Conventional Commits message',
    instruction: COMMIT_INSTRUCTION,
  },
  {
    name: 'caveman-review',
    skillID: 'caveman-plugin-review',
    feature: 'review',
    description: 'Review code with one line per finding',
    instruction: REVIEW_INSTRUCTION,
  },
]

/** Names of the enabled mode commands. */
export function modeCommands(config: CavemanConfig): string[] {
  return config.enabled && config.features.caveman ? MODE_COMMANDS : []
}

export function promptCommands(config: CavemanConfig): PromptCommand[] {
  return config.enabled ? PROMPT_COMMANDS.filter((command) => config.features[command.feature]) : []
}

/** What the user sees in the transcript instead of the full instructions. */
export function visibleText(name: string, args: string): string {
  return args ? `/${name} ${args}` : `/${name}`
}

/** Whether a prompt opens with the phrase that turns the mode off, such as "stop caveman. Explain again." */
export function isStopPhrase(text: string): boolean {
  return /^\s*(stop caveman|normal mode)\s*([.!,;:\n]|$)/i.test(text)
}

export interface ModeResult {
  /** Mode to store; absent when the command did not change it. */
  mode?: CavemanMode
  /** Short confirmation for the user. */
  message: string
}

export function runModeCommand(args: string, current: CavemanMode): ModeResult {
  const requested = args.trim().toLowerCase()
  if (!requested) return { message: `Caveman mode: ${current}. Available: ${CAVEMAN_MODES.join(', ')}` }

  const mode = requested === 'normal' || requested === 'stop' ? 'off' : requested
  if (!isCavemanMode(mode)) {
    return { message: `Unknown caveman mode "${requested}", still ${current}. Available: ${CAVEMAN_MODES.join(', ')}` }
  }
  return { mode, message: `Caveman mode: ${mode}` }
}
