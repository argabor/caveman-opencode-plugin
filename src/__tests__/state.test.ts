import { describe, it, expect } from 'bun:test'
import { createModeStore } from '../state'

function memoryStorage() {
  const data = new Map<string, unknown>()
  return {
    data,
    get: async (key: string) => data.get(key),
    set: async (key: string, value: string) => void data.set(key, value),
  }
}

describe('createModeStore', () => {
  it('follows the default until the user picks a mode', async () => {
    const store = createModeStore()
    expect(await store.get('a', 'full')).toBe('full')
    await store.set('a', 'off')
    expect(await store.get('a', 'full')).toBe('off')
    expect(await store.get('b', 'full')).toBe('full')
  })

  it('restores the mode from storage after a restart', async () => {
    const storage = memoryStorage()
    await createModeStore(storage).set('a', 'ultra')
    expect(await createModeStore(storage).get('a', 'off')).toBe('ultra')
  })

  it('ignores an invalid stored value', async () => {
    const storage = memoryStorage()
    storage.data.set('mode/a', 'banana')
    expect(await createModeStore(storage).get('a', 'lite')).toBe('lite')
  })
})
