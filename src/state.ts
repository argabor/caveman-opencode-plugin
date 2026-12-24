import { isCavemanMode } from './config'
import type { CavemanMode } from './config'

/** The part of the V2 `ctx.storage` API used to keep modes across restarts. */
export interface ModeStorage {
  get(key: string): Promise<unknown>
  set(key: string, value: string): Promise<void>
}

export interface ModeStore {
  get(sessionID: string, defaultMode: CavemanMode): Promise<CavemanMode>
  set(sessionID: string, mode: CavemanMode): Promise<void>
}

/** V1 has no plugin storage, so its modes last until the process exits. */
export function memoryStorage(): ModeStorage {
  const data = new Map<string, string>()
  return {
    get: async (key) => data.get(key),
    set: async (key, value) => void data.set(key, value),
  }
}

/**
 * Holds the mode the user explicitly chose in each session. Sessions without a
 * choice follow `defaultMode`.
 */
export function createModeStore(storage: ModeStorage): ModeStore {
  const key = (sessionID: string) => `mode/${sessionID}`
  return {
    async get(sessionID, defaultMode) {
      const stored = await storage.get(key(sessionID))
      return isCavemanMode(stored) ? stored : defaultMode
    },
    set: (sessionID, mode) => storage.set(key(sessionID), mode),
  }
}
