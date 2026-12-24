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

/**
 * Holds the mode the user explicitly chose in each session. Sessions without a
 * choice follow `defaultMode`. Without `storage` (V1) modes live in memory only.
 */
export function createModeStore(storage?: ModeStorage): ModeStore {
  const cache = new Map<string, CavemanMode | undefined>()
  const key = (sessionID: string) => `mode/${sessionID}`

  return {
    async get(sessionID, defaultMode) {
      if (!cache.has(sessionID)) {
        const stored = await storage?.get(key(sessionID))
        // A concurrent set() wins over the value read from storage.
        if (!cache.has(sessionID)) cache.set(sessionID, isCavemanMode(stored) ? stored : undefined)
      }
      return cache.get(sessionID) ?? defaultMode
    },
    async set(sessionID, mode) {
      cache.set(sessionID, mode)
      await storage?.set(key(sessionID), mode)
    },
  }
}
