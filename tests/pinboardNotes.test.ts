import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_PIN_NOTE_LENGTH, loadPins, parseStoredPins, savePins } from '../src/lib/cards.ts'
import { pinMatchesQuery, pinSearchText } from '../src/lib/pinboardFilter.ts'
import { buildPinboardBundle } from '../src/lib/pinboardExport.ts'
import { importPinboardBundle } from '../src/lib/pinboardImport.ts'
import { buildReportHtml } from '../src/lib/reportHtml.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    lensType: 'ela',
    title: 'SPLICE FOUND',
    subtitle: '03-forensic-edit.jpg · Δ 6.4% · 22× · Q75',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-gain: 22;\n}',
    json: { kind: 'loupe.report', specimen: { name: '03-forensic-edit.jpg' } },
    ...overrides,
  }
}

test('parseStoredPins keeps valid notes, drops blank notes, and caps length', () => {
  const valid = { ...makePin(), note: 'cloned masonry' }
  const blank = { ...makePin({ id: 'pin-2' }), note: '   ' }
  const nonString = { ...makePin({ id: 'pin-3' }), note: 42 }
  const long = { ...makePin({ id: 'pin-4' }), note: 'x'.repeat(MAX_PIN_NOTE_LENGTH + 25) }

  const pins = parseStoredPins(JSON.stringify([valid, blank, nonString, long]))
  assert.equal(pins.length, 4)
  assert.equal(pins[0].note, 'cloned masonry')
  assert.equal('note' in pins[1], false)
  assert.equal('note' in pins[2], false)
  assert.equal(pins[3].note?.length, MAX_PIN_NOTE_LENGTH)
})

test('savePins and loadPins round-trip notes through localStorage', () => {
  const store = new Map<string, string>()
  const previous = (globalThis as { window?: unknown }).window
  ;(globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
      removeItem: (key: string) => {
        store.delete(key)
      },
    },
  }
  try {
    savePins([makePin({ note: 'inspect upper-left corner' })])
    const loaded = loadPins()
    assert.equal(loaded.length, 1)
    assert.equal(loaded[0].note, 'inspect upper-left corner')
    const raw = store.get('loupe.pins.v1') ?? ''
    assert.ok(raw.includes('inspect upper-left corner'))
  } finally {
    if (previous === undefined) {
      delete (globalThis as { window?: unknown }).window
    } else {
      ;(globalThis as { window?: unknown }).window = previous
    }
  }
})

test('pin notes are included in pinboard text search', () => {
  const pin = makePin({ note: 'cloned masonry seam' })
  assert.ok(pinSearchText(pin).includes('cloned masonry seam'))
  assert.equal(pinMatchesQuery(pin, 'masonry'), true)
  assert.equal(pinMatchesQuery(pin, '03-forensic masonry'), true)
  assert.equal(pinMatchesQuery(pin, 'dither'), false)
})

test('pin notes travel through JSON bundle and HTML report exports', () => {
  const pin = makePin({ note: 'check <b>shadow</b>' })
  const bundle = buildPinboardBundle([pin], '2026-12-29T00:00:00.000Z')
  assert.equal(bundle.pins[0].note, 'check <b>shadow</b>')

  const imported = importPinboardBundle(JSON.stringify(bundle))
  assert.equal(imported.ok, true)
  assert.equal(imported.pins[0].note, 'check <b>shadow</b>')

  const html = buildReportHtml([pin], { generatedAt: '2026-12-29T00:00:00.000Z' })
  assert.ok(html.includes('Operator note'))
  assert.ok(html.includes('check &lt;b&gt;shadow&lt;/b&gt;'))
  assert.equal(html.includes('check <b>shadow</b>'), false)

  const clean = buildPinboardBundle([makePin()], '2026-12-29T00:00:00.000Z')
  assert.equal('note' in clean.pins[0], false)
})
