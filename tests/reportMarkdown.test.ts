import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MARKDOWN_COLUMNS,
  buildPinboardMarkdown,
  escapeMarkdownCell,
  markdownTable,
} from '../src/lib/reportMarkdown.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    lensType: 'ela',
    title: 'SPLICE FOUND',
    subtitle: '03-forensic-edit.jpg · Δ 6.4% · 22× · Q75',
    note: 'cloned masonry seam',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-gain: 22;\n}',
    json: {
      kind: 'loupe.report',
      specimen: { name: '03-forensic-edit.jpg' },
      verdict: { matched: true, label: 'SPLICE SIGNATURE DETECTED' },
    },
    ...overrides,
  }
}

test('escapeMarkdownCell leaves plain text untouched and handles empty values', () => {
  assert.equal(escapeMarkdownCell('plain'), 'plain')
  assert.equal(escapeMarkdownCell(''), '')
  assert.equal(escapeMarkdownCell(null), '')
  assert.equal(escapeMarkdownCell(undefined), '')
  assert.equal(escapeMarkdownCell(0), '0')
  assert.equal(escapeMarkdownCell(false), 'false')
})

test('escapeMarkdownCell escapes table pipes, backslashes and newlines', () => {
  assert.equal(escapeMarkdownCell('a|b'), 'a\\|b')
  assert.equal(escapeMarkdownCell('| start | end |'), '\\| start \\| end \\|')
  assert.equal(escapeMarkdownCell('c:\\temp'), 'c:\\\\temp')
  assert.equal(escapeMarkdownCell('line1\nline2'), 'line1<br>line2')
  assert.equal(escapeMarkdownCell('line1\r\nline2'), 'line1<br>line2')
  assert.equal(escapeMarkdownCell('line1\rline2'), 'line1<br>line2')
  assert.equal(escapeMarkdownCell('a\\|b\nc'), 'a\\\\\\|b<br>c')
  assert.equal(escapeMarkdownCell('=cmd|calc'), '=cmd\\|calc')
})

test('markdownTable writes a GFM header, separator and escaped rows', () => {
  const table = markdownTable(
    ['Name', 'Value'],
    [
      ['a|b', 'line1\nline2'],
      ['only-one'],
      ['extra', 'cell', 'ignored'],
    ],
  )
  assert.equal(
    table,
    [
      '| Name | Value |',
      '| --- | --- |',
      '| a\\|b | line1<br>line2 |',
      '| only-one |  |',
      '| extra | cell |',
    ].join('\n'),
  )
  assert.equal(markdownTable(['A'], []), '| A |\n| --- |')
})

test('buildPinboardMarkdown renders a summary table and per-card sections', () => {
  const markdown = buildPinboardMarkdown([makePin()], {
    generatedAt: '2026-12-29T00:00:00.000Z',
  })
  assert.ok(markdown.startsWith('# LOUPE — Pinboard lab report\n'))
  assert.ok(markdown.includes('Generated: 2026-12-29T00:00:00.000Z · 1 card\n'))
  assert.ok(markdown.includes('## Pinned readings'))
  assert.ok(markdown.includes(`| ${MARKDOWN_COLUMNS.join(' | ')} |`))
  assert.ok(
    markdown.includes(
      '| 01 | report | ela | SPLICE FOUND | 03-forensic-edit.jpg | SPLICE SIGNATURE DETECTED | 2023-11-14T22:13:20.000Z | cloned masonry seam |',
    ),
  )
  assert.ok(markdown.includes('## Card 01 · SPLICE FOUND'))
  assert.ok(markdown.includes('| Kind | report |'))
  assert.ok(markdown.includes('| Lens | ela |'))
  assert.ok(markdown.includes('| Specimen | 03-forensic-edit.jpg |'))
  assert.ok(markdown.includes('### Operator note\n\ncloned masonry seam'))
  assert.ok(markdown.includes('```css\n:root {\n  --report-gain: 22;\n}\n```'))
  assert.ok(markdown.includes('```json\n{\n  "kind": "loupe.report"'))
  assert.ok(markdown.endsWith('\n'))
})

test('buildPinboardMarkdown escapes pipes in titles, notes and verdicts', () => {
  const pin = makePin({
    title: 'SPLICE | "FOUND"',
    note: 'line1 | line2\nline3',
    json: {
      kind: 'loupe.report',
      specimen: { name: '03-forensic-edit.jpg' },
      verdict: { matched: true, label: 'SPLICE | SIGNATURE' },
    },
  })
  const markdown = buildPinboardMarkdown([pin], {
    generatedAt: '2026-12-29T00:00:00.000Z',
    title: 'Lab #1 | Report',
  })
  assert.ok(markdown.startsWith('# Lab #1 | Report\n'))
  assert.ok(markdown.includes('| 01 | report | ela | SPLICE \\| "FOUND" |'))
  assert.ok(markdown.includes('| SPLICE \\| SIGNATURE |'))
  assert.ok(markdown.includes('line1 \\| line2<br>line3'))
  // Detail sections keep the operator note's line breaks intact.
  assert.ok(markdown.includes('### Operator note\n\nline1 | line2\nline3'))
  const summaryRow = markdown.split('\n').find((line) => line.startsWith('| 01 |'))
  assert.ok(summaryRow)
  // Every row has the same number of unescaped cells as the header.
  const cellCount = (line: string) => line.replace(/\\\|/g, '').split('|').length
  assert.equal(cellCount(summaryRow), cellCount(`| ${MARKDOWN_COLUMNS.join(' | ')} |`))
})

test('buildPinboardMarkdown fences payloads that contain backtick runs', () => {
  const pin = makePin({
    css: '/* ``` code ``` */\n.a { color: red; }',
  })
  const markdown = buildPinboardMarkdown([pin], {
    generatedAt: '2026-12-29T00:00:00.000Z',
  })
  assert.ok(markdown.includes('````css\n/* ``` code ``` */\n.a { color: red; }\n````'))
})

test('buildPinboardMarkdown handles swatch cards and missing notes', () => {
  const swatch = makePin({
    id: 'pin-swatch',
    kind: 'swatch',
    lensType: 'chroma',
    title: 'SWATCH #FF4F00',
    subtitle: '02-color-study.jpg · 4.50:1 AA',
    note: undefined,
    json: { kind: 'loupe.swatch', specimen: '02-color-study.jpg' },
  })
  const markdown = buildPinboardMarkdown([swatch], {
    generatedAt: '2026-12-29T00:00:00.000Z',
  })
  assert.ok(markdown.includes('| 01 | swatch | chroma | SWATCH #FF4F00 | 02-color-study.jpg |  | 2023-11-14T22:13:20.000Z |  |'))
  assert.ok(markdown.includes('## Card 01 · SWATCH #FF4F00'))
  assert.equal(markdown.includes('### Operator note'), false)
  assert.ok(markdown.includes('Generated: 2026-12-29T00:00:00.000Z · 1 card'))
})

test('buildPinboardMarkdown includes optional fingerprints in summary and card tables', () => {
  const print = '0123456789abcdef'
  const markdown = buildPinboardMarkdown(
    [makePin({ fingerprint: print }), makePin({ id: 'pin-2', title: 'NO PRINT' })],
    { generatedAt: '2026-12-29T00:00:00.000Z' },
  )
  assert.ok(markdown.includes(`| ${MARKDOWN_COLUMNS.join(' | ')} | Fingerprint |`))
  assert.ok(
    markdown.includes(
      `| 01 | report | ela | SPLICE FOUND | 03-forensic-edit.jpg | SPLICE SIGNATURE DETECTED | 2023-11-14T22:13:20.000Z | cloned masonry seam | ${print} |`,
    ),
  )
  assert.ok(
    markdown.includes(
      '| 02 | report | ela | NO PRINT | 03-forensic-edit.jpg | SPLICE SIGNATURE DETECTED | 2023-11-14T22:13:20.000Z | cloned masonry seam |  |',
    ),
  )
  assert.ok(markdown.includes(`| Fingerprint | ${print} |`))
  const [cardOne, cardTwo] = markdown.split('## Card 02')
  assert.ok(cardOne.includes('| Fingerprint |'))
  assert.equal(cardTwo.includes('| Fingerprint |'), false)
})

test('buildPinboardMarkdown falls back to the JSON specimen fingerprint and hides invalid values', () => {
  const fromJson = makePin({
    json: {
      kind: 'loupe.report',
      specimen: { name: '03-forensic-edit.jpg', fingerprint: 'fedcba9876543210' },
      verdict: { label: 'SPLICE SIGNATURE DETECTED' },
    },
  })
  const markdown = buildPinboardMarkdown([fromJson], {
    generatedAt: '2026-12-29T00:00:00.000Z',
  })
  assert.ok(markdown.includes('| Fingerprint | fedcba9876543210 |'))
  assert.ok(markdown.includes('| fedcba9876543210 |'))

  const invalid = buildPinboardMarkdown([makePin({ fingerprint: 'zzzz' })], {
    generatedAt: '2026-12-29T00:00:00.000Z',
  })
  assert.equal(invalid.includes('Fingerprint'), false)
  assert.equal(invalid.includes('zzzz'), false)
})

test('buildPinboardMarkdown handles an empty pinboard', () => {
  const markdown = buildPinboardMarkdown([], { generatedAt: '2026-12-29T00:00:00.000Z' })
  assert.equal(
    markdown,
    '# LOUPE — Pinboard lab report\n\nGenerated: 2026-12-29T00:00:00.000Z · 0 cards\n\nNo pinned cards.\n',
  )
})
