import { describe, it, expect, beforeEach, afterEach } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import plugin, { commandPrompt } from '../index'
import { COMMIT_INSTRUCTION } from '../skills/commit'

let directory: string
let savedConfigHome: string | undefined

function writeConfig(features: Record<string, boolean>) {
  writeFileSync(join(directory, 'caveman.json'), JSON.stringify({ features }))
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'caveman-plugin-'))
  savedConfigHome = process.env.XDG_CONFIG_HOME
  process.env.XDG_CONFIG_HOME = directory
  writeConfig({ review: false })
})

afterEach(() => {
  if (savedConfigHome === undefined) delete process.env.XDG_CONFIG_HOME
  else process.env.XDG_CONFIG_HOME = savedConfigHome
  rmSync(directory, { recursive: true, force: true })
})

async function loadPlugin(location: object = { directory, project: { directory } }) {
  const commands = new Map<string, any>()
  const skills = new Map<string, any>()
  const prompts: any[] = []
  const synthetic: any[] = []
  const stored = new Map<string, unknown>()
  let context: any
  await plugin.setup({
    location,
    options: {},
    storage: { get: async (k: string) => stored.get(k), set: async (k: string, v: string) => void stored.set(k, v) },
    session: {
      hook: async (_name: string, callback: any) => void (context = callback),
      prompt: async (input: any) => void prompts.push(input),
      synthetic: async (input: any) => void synthetic.push(input),
    },
    skill: { transform: async (cb: any) => cb({ add: (s: any) => skills.set(s.id, s) }) },
    command: { transform: async (cb: any) => cb({ add: (c: any) => commands.set(c.name, c) }) },
  } as any)
  const system = async (sessionID: string) => {
    const event = { sessionID, system: [] as { text: string }[] }
    await context(event)
    return event.system.map((part) => part.text).join('\n')
  }
  return { commands, skills, prompts, synthetic, system }
}

describe('plugin', () => {
  it('reads features from the project directory, not the process cwd', async () => {
    const { commands, skills } = await loadPlugin()
    expect([...commands.keys()]).toEqual(['caveman', 'caveman-mode', 'caveman-commit'])
    expect([...skills.keys()]).toEqual(['caveman-plugin-commit'])
  })

  it('finds the repository root config from a subdirectory', async () => {
    const nested = join(directory, 'packages', 'a')
    mkdirSync(nested, { recursive: true })
    const { commands } = await loadPlugin({ directory: nested, project: { directory } })
    expect(commands.has('caveman-commit')).toBe(true)
    expect(commands.has('caveman-review')).toBe(false)
  })

  it('stops commands and injection once caveman.json disables them', async () => {
    const { commands, prompts, synthetic, system } = await loadPlugin()
    await commands.get('caveman').execute({ sessionID: 's', prompt: { text: 'full' }, delivery: 'steer' })
    writeConfig({ caveman: false, commit: false })
    const run = (name: string, text: string) => commands.get(name).execute({ sessionID: 's', prompt: { text }, delivery: 'steer' })
    await expect(run('caveman', 'lite')).rejects.toThrow('disabled')
    await expect(run('caveman-commit', '')).rejects.toThrow('disabled')
    expect(prompts).toEqual([])
    expect(synthetic).toHaveLength(1)
    expect(await system('s')).toBe('')
  })

  it('attaches the commit instructions as a skill instead of prompt text', async () => {
    const { commands, skills, prompts } = await loadPlugin()
    await commands.get('caveman-commit').execute({ sessionID: 's', prompt: { text: 'fix login' }, delivery: 'steer' })
    expect(prompts).toEqual([
      { sessionID: 's', text: '/caveman-commit fix login', skills: [{ id: 'caveman-plugin-commit' }], delivery: 'steer' },
    ])
    expect(skills.get('caveman-plugin-commit').content).toBe(COMMIT_INSTRUCTION)
  })

  it('switches mode without starting a model turn', async () => {
    const { commands, prompts, synthetic, system } = await loadPlugin()
    expect(await system('s')).toBe('')
    await commands.get('caveman').execute({ sessionID: 's', prompt: { text: 'lite' }, delivery: 'steer' })
    expect(prompts).toEqual([])
    expect(synthetic[0]).toMatchObject({ description: 'Caveman mode: lite', resume: false })
    expect(await system('s')).toContain('Lite intensity')
  })

  for (const [origin, start] of [['the full command line', 16], ['the arguments', 0]] as const) {
    it(`keeps mentions on their text when offsets count from ${origin}`, () => {
      const mention = { start, end: start + 5, text: '@a.ts' }
      const result = commandPrompt('caveman-review', 'x', {
        text: '@a.ts',
        files: [{ uri: 'file:///a.ts', mention }],
        agents: [{ name: 'a', mention }],
        skills: [{ id: 'a', mention }],
      })
      for (const items of [result.files!, result.agents!, result.skills!]) {
        expect(result.text!.slice(items[0]!.mention!.start, items[0]!.mention!.end)).toBe('@a.ts')
      }
    })
  }
})
