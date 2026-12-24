import { describe, it, expect } from 'bun:test'
import { createModeStore } from '../state'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    get: async (key: string) => data.get(key),
    set: async (key: string, value: string) => void data.set(key, value),
  }
}

describe('createModeStore', () => {
  it('follows the default until the user picks a mode', async () => {
    const store = createModeStore(memoryStorage())
    expect(await store.get('a', 'full')).toBe('full')
    await store.set('a', 'off')
    expect(await store.get('a', 'full')).toBe('off')
    expect(await store.get('b', 'full')).toBe('full')
  })

  it('shares changes between stores on the same storage', async () => {
    const storage = memoryStorage()
    const [first, second] = [createModeStore(storage), createModeStore(storage)]
    await first.set('a', 'ultra')
    expect(await second.get('a', 'off')).toBe('ultra')
    await first.set('a', 'lite')
    expect(await second.get('a', 'off')).toBe('lite')
  })

  it('keeps the old mode when saving fails', async () => {
    const store = createModeStore({ get: async () => 'lite', set: () => Promise.reject(new Error('disk full')) })
    await expect(store.set('a', 'ultra')).rejects.toThrow('disk full')
    expect(await store.get('a', 'off')).toBe('lite')
  })

  it('ignores an invalid stored value', async () => {
    const storage = memoryStorage()
    await storage.set('mode/a', 'banana')
    expect(await createModeStore(storage).get('a', 'lite')).toBe('lite')
  })
})
