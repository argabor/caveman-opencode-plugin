import { describe, it, expect } from 'bun:test'
import { modeCommands, promptCommands, runModeCommand } from '../commands'
import { loadConfig } from '../config'
import { COMMIT_INSTRUCTION } from '../skills/commit'

function config(overrides: { enabled?: boolean; commit?: boolean } = {}) {
  const { config } = loadConfig({ projectDir: '/nonexistent', configHome: '/nonexistent' })
  config.enabled = overrides.enabled ?? true
  config.features.commit = overrides.commit ?? true
  return config
}

describe('runModeCommand', () => {
  it('sets a valid mode, ignoring case and whitespace', () => {
    expect(runModeCommand(' Lite ', 'off').mode).toBe('lite')
  })

  it('treats normal and stop as off', () => {
    expect(runModeCommand('normal', 'full').mode).toBe('off')
    expect(runModeCommand('stop', 'full').mode).toBe('off')
  })

  it('rejects an unknown mode without changing the current one', () => {
    const result = runModeCommand('banana', 'full')
    expect(result.mode).toBeUndefined()
    expect(result.message).toContain('still full')
  })

  it('reports the current mode without arguments', () => {
    const result = runModeCommand('', 'ultra')
    expect(result.mode).toBeUndefined()
    expect(result.message).toContain('ultra')
  })
})

describe('enabled commands', () => {
  it('lists every command by default', () => {
    expect(modeCommands(config())).toEqual(['caveman', 'caveman-mode'])
    expect(promptCommands(config()).map((c) => c.name)).toEqual(['caveman-commit', 'caveman-review'])
  })

  it('leaves out disabled features', () => {
    expect(promptCommands(config({ commit: false })).map((c) => c.name)).toEqual(['caveman-review'])
  })

  it('leaves out everything when the plugin is disabled', () => {
    expect(modeCommands(config({ enabled: false }))).toEqual([])
    expect(promptCommands(config({ enabled: false }))).toEqual([])
  })
})

it('tells the model not to wrap commit bodies', () => {
  expect(COMMIT_INSTRUCTION).toContain('Never hard-wrap')
  expect(COMMIT_INSTRUCTION).not.toContain('Wrap at 72')
})
