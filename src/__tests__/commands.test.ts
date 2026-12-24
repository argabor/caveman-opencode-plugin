import { describe, it, expect } from 'bun:test'
import { isStopPhrase, modeCommands, promptCommands, runModeCommand } from '../commands'
import { CAVEMAN_MODES, loadConfig } from '../config'
import { getCavemanSystemInstruction } from '../skills/caveman'
import { COMMIT_INSTRUCTION } from '../skills/commit'
import { REVIEW_INSTRUCTION } from '../skills/review'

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

it('recognizes the stop phrase only as an opening statement', () => {
  for (const text of ['stop caveman', ' Normal mode!', 'stop caveman\nand explain']) expect(isStopPhrase(text)).toBe(true)
  for (const text of ['normal mode is broken', 'do not stop caveman', '/caveman-commit stop caveman']) {
    expect(isStopPhrase(text)).toBe(false)
  }
})

describe('style prompt', () => {
  for (const mode of CAVEMAN_MODES) {
    if (mode === 'off') continue
    it(`stays short and sets one reply language in ${mode}`, () => {
      const prompt = getCavemanSystemInstruction(mode)
      expect(prompt.length).toBeLessThanOrEqual(1100)
      expect(prompt.includes("Reply in the user's language")).toBe(!mode.startsWith('wenyan'))
      expect(prompt.includes('Reply in classical Chinese')).toBe(mode.startsWith('wenyan'))
    })
  }
})

it('tells the model not to wrap review findings', () => {
  expect(REVIEW_INSTRUCTION).toContain('Never hard-wrap')
})

it('tells the model not to wrap commit bodies', () => {
  expect(COMMIT_INSTRUCTION).toContain('Never hard-wrap')
  expect(COMMIT_INSTRUCTION).not.toContain('Wrap at 72')
})
