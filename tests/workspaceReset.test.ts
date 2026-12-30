import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_WORKSPACE_THEME,
  PIN_STORAGE_KEY,
  cleanWorkspaceUrl,
  clearPinnedStorage,
  defaultSpecimenAfterReset,
} from '../src/lib/workspaceReset.ts'

test('workspace reset constants name the stored pinboard key and default theme', () => {
  assert.equal(PIN_STORAGE_KEY, 'loupe.pins.v1')
  assert.equal(DEFAULT_WORKSPACE_THEME, 'darkroom')
})

test('clearPinnedStorage removes the pinboard key and reports success', () => {
  const removed: string[] = []
  const storage = { removeItem: (key: string) => removed.push(key) }
  assert.equal(clearPinnedStorage(storage), true)
  assert.deepEqual(removed, ['loupe.pins.v1'])
  assert.equal(clearPinnedStorage(storage, 'custom.key'), true)
  assert.deepEqual(removed, ['loupe.pins.v1', 'custom.key'])
})

test('clearPinnedStorage fails safely without usable storage', () => {
  assert.equal(clearPinnedStorage(null), false)
  assert.equal(clearPinnedStorage(undefined), false)
  const throwing = {
    removeItem: () => {
      throw new Error('blocked')
    },
  }
  assert.equal(clearPinnedStorage(throwing), false)
})

test('defaultSpecimenAfterReset picks the forensic plate first', () => {
  const specimens = [
    { id: 'plain-a' },
    { id: 'forensic', forensic: { spliceBox: {} } },
    { id: 'plain-b', forensic: undefined },
  ]
  assert.equal(defaultSpecimenAfterReset(specimens)?.id, 'forensic')
  assert.equal(specimens[0].id, 'plain-a')
})

test('defaultSpecimenAfterReset falls back to the first specimen or null', () => {
  assert.equal(defaultSpecimenAfterReset([{ id: 'first' }, { id: 'second' }])?.id, 'first')
  assert.equal(defaultSpecimenAfterReset([]), null)
})

test('cleanWorkspaceUrl strips the hash and keeps path and query', () => {
  assert.equal(cleanWorkspaceUrl('/', ''), '/')
  assert.equal(cleanWorkspaceUrl('/loupe/', '?mode=lab'), '/loupe/?mode=lab')
  assert.equal(cleanWorkspaceUrl('/index.html', '?x=1&y=2'), '/index.html?x=1&y=2')
})
