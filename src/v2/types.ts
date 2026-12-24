/**
 * Minimal, hand-mirrored subset of the OpenCode V2 plugin API.
 *
 * Why hand-mirrored instead of `import type { ... } from '@opencode/plugin'`:
 * the same package must still load on V1 hosts, where `@opencode/plugin` may not
 * be resolvable. Keeping the types local avoids any runtime/type resolution
 * dependency on the V2 package, so a single build works on both generations.
 *
 * Reference: https://opencode.ai/docs/build/plugins/server
 * Mirrored against the V2 plugin API of @opencode/plugin 2.6.7.
 */

export interface V2SystemPart {
  type: 'text'
  text: string
}

/** Payload of `ctx.session.hook("context", ...)` — the outgoing model request. */
export interface V2ContextEvent {
  readonly sessionID: string
  system: V2SystemPart[]
  messages: unknown[]
  options: Record<string, unknown>
}

export interface V2Mention {
  start: number
  end: number
  text: string
}

export interface V2PromptInput {
  text?: string
  files?: { uri: string; mention?: V2Mention }[]
  agents?: { name: string; mention?: V2Mention }[]
  skills?: { id: string; mention?: V2Mention }[]
  [key: string]: unknown
}

export interface V2CommandInvocation {
  sessionID: string
  prompt: V2PromptInput
  delivery: 'steer' | 'queue'
}

export interface V2CommandDefinition {
  name: string
  description?: string
  execute(input: V2CommandInvocation): Promise<void>
}

export interface V2CommandEditor {
  add(definition: V2CommandDefinition): void
}

export interface V2Registration {
  dispose(): Promise<void>
}

export interface V2SessionDomain {
  hook(
    name: 'context',
    callback: (event: V2ContextEvent) => Promise<void> | void,
  ): Promise<V2Registration>
  prompt(input: Record<string, unknown>): Promise<unknown>
  synthetic(input: {
    sessionID: string
    text: string
    /** Shown in the transcript instead of `text`. */
    description?: string
    /** `false` adds the message without starting the agent. */
    resume?: boolean
  }): Promise<unknown>
}

export interface V2Skill {
  id: string
  name: string
  description?: string
  autoinvoke?: boolean
  path: string
  content: string
}

export interface V2SkillDomain {
  transform(callback: (editor: { add(skill: V2Skill): void }) => void): Promise<V2Registration>
}

export interface V2Storage {
  get(key: string): Promise<unknown>
  set(key: string, value: string): Promise<void>
}

export interface V2CommandDomain {
  transform(callback: (editor: V2CommandEditor) => void): Promise<V2Registration>
}

export interface V2Location {
  directory: string
  workspaceID?: string
  project?: { id: string; directory: string; canonical: string }
}

export interface V2PluginContext {
  app: { version: string; channel: string }
  location: V2Location
  options: Record<string, unknown>
  session: V2SessionDomain
  command: V2CommandDomain
  skill: V2SkillDomain
  storage: V2Storage
}

/** The V2 half of the dual-generation default export. */
export interface V2Plugin {
  id: string
  setup(ctx: V2PluginContext): Promise<void> | void
}
