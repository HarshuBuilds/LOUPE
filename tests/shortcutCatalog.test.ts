import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  REQUIRED_HOTKEYS,
  SHORTCUT_CATALOG,
  auditShortcutCatalog,
  normalizeShortcutBinding,
} from '../src/lib/shortcutCatalog.ts'
import type { ShortcutEntry } from '../src/lib/shortcutCatalog.ts'

test('the default shortcut catalog passes the conflict and completeness audit', () => {
  const result = auditShortcutCatalog()
  assert.equal(result.ok, true)
  assert.deepEqual(result.duplicateBindings, [])
  assert.deepEqual(result.duplicateKeys, [])
  assert.deepEqual(result.missingDescriptions, [])
  assert.deepEqual(result.missingKeys, [])
  assert.deepEqual(result.uncovered, [])
  assert.deepEqual(result.unknown, [])
})

test('the catalog lists every bound hotkey exactly once', () => {
  const counts = new Map<string, number>()
  for (const entry of SHORTCUT_CATALOG) {
    for (const binding of entry.bindings) {
      const token = normalizeShortcutBinding(binding)
      counts.set(token, (counts.get(token) ?? 0) + 1)
    }
  }
  for (const token of REQUIRED_HOTKEYS) {
    assert.equal(counts.get(token), 1, `${token} should be listed exactly once`)
  }
  assert.equal(counts.size, REQUIRED_HOTKEYS.length)
})

test('the catalog has unique ids and non-empty descriptions and key labels', () => {
  const ids = new Set<string>()
  for (const entry of SHORTCUT_CATALOG) {
    assert.ok(entry.id.length > 0)
    assert.equal(ids.has(entry.id), false, `duplicate id ${entry.id}`)
    ids.add(entry.id)
    assert.ok(entry.keys.trim().length > 0, `${entry.id} needs keys`)
    assert.ok(entry.description.trim().length > 0, `${entry.id} needs a description`)
    if (entry.kind === 'key') assert.ok(entry.bindings.length > 0, `${entry.id} needs bindings`)
  }
  const labels = SHORTCUT_CATALOG.map((entry) => entry.keys)
  assert.ok(labels.includes('A / B / C / D'))
  assert.ok(labels.includes('Z'))
  assert.ok(labels.includes('? / F1'))
})

test('normalizeShortcutBinding trims, lowercases and collapses spaces', () => {
  assert.equal(normalizeShortcutBinding(' Z '), 'z')
  assert.equal(normalizeShortcutBinding('F1'), 'f1')
  assert.equal(normalizeShortcutBinding('Shift + ArrowUp'), 'shift + arrowup')
  assert.equal(normalizeShortcutBinding('  shift+ArrowUp  '), 'shift+arrowup')
  assert.equal(normalizeShortcutBinding(''), '')
})

test('auditShortcutCatalog reports duplicate bindings across entries', () => {
  const entries: ShortcutEntry[] = [
    ...SHORTCUT_CATALOG,
    { id: 'extra-zoom', keys: 'Z again', bindings: [' Z '], description: 'Duplicate zoom key' },
  ]
  const result = auditShortcutCatalog(entries)
  assert.equal(result.ok, false)
  assert.deepEqual(result.duplicateBindings, ['z'])
  assert.deepEqual(result.uncovered, [])
  assert.deepEqual(result.unknown, [])
})

test('auditShortcutCatalog reports duplicate display keys and repeated requirements', () => {
  const entries: ShortcutEntry[] = [
    ...SHORTCUT_CATALOG,
    { id: 'extra-clear', keys: 'R', bindings: [], description: 'Second clear row' },
  ]
  const result = auditShortcutCatalog(entries)
  assert.equal(result.ok, false)
  assert.deepEqual(result.duplicateKeys, ['R'])

  const repeated = auditShortcutCatalog(SHORTCUT_CATALOG, [...REQUIRED_HOTKEYS, 'z'])
  assert.equal(repeated.ok, false)
  assert.deepEqual(repeated.duplicateBindings, ['z'])
})

test('auditShortcutCatalog reports missing descriptions and key labels', () => {
  const entries: ShortcutEntry[] = [
    ...SHORTCUT_CATALOG,
    { id: 'blank-description', keys: 'Q', bindings: [], description: '   ' },
    { id: 'blank-keys', keys: '', bindings: [], description: 'Has a description' },
  ]
  const result = auditShortcutCatalog(entries)
  assert.equal(result.ok, false)
  assert.deepEqual(result.missingDescriptions, ['Q'])
  assert.deepEqual(result.missingKeys, ['blank-keys'])
})

test('auditShortcutCatalog reports uncovered and unknown bindings', () => {
  const trimmed = SHORTCUT_CATALOG.filter((entry) => entry.id !== 'compare-zoom')
  const result = auditShortcutCatalog(trimmed)
  assert.equal(result.ok, false)
  assert.deepEqual(result.uncovered, ['z'])

  const extra: ShortcutEntry[] = [
    ...SHORTCUT_CATALOG,
    { id: 'extra-unused', keys: 'Q', bindings: ['q'], description: 'Not bound in the app' },
  ]
  const unknownResult = auditShortcutCatalog(extra)
  assert.equal(unknownResult.ok, false)
  assert.deepEqual(unknownResult.unknown, ['q'])

  const customRequired = auditShortcutCatalog(SHORTCUT_CATALOG, [...REQUIRED_HOTKEYS, 'q'])
  assert.equal(customRequired.ok, false)
  assert.deepEqual(customRequired.uncovered, ['q'])
})

test('auditShortcutCatalog works with a minimal custom catalog', () => {
  const entries: ShortcutEntry[] = [
    { id: 'theme', keys: 'T', bindings: ['t'], description: 'Toggle theme' },
    { id: 'note', keys: 'Note', bindings: [], description: 'Plain note row' },
  ]
  const result = auditShortcutCatalog(entries, ['T'])
  assert.equal(result.ok, true)
  assert.deepEqual(result.duplicateBindings, [])
  assert.deepEqual(result.uncovered, [])
  assert.deepEqual(result.unknown, [])
})
