import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  REPORT_PREVIEW_EMPTY_MESSAGE,
  buildReportPreview,
  escapePreviewText,
  formatPreviewTitle,
} from '../src/lib/reportPreview.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    lensType: 'ela',
    title: 'ELA SNAPSHOT',
    subtitle: '03-forensic-edit.jpg · Δ 1.0% · 22× · Q75',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-gain: 22;\n}',
    json: { kind: 'loupe.report', specimen: { name: '03-forensic-edit.jpg' } },
    ...overrides,
  }
}

test('buildReportPreview generates Markdown, HTML and dated filenames', () => {
  const preview = buildReportPreview([makePin()], { generatedAt: '2026-12-29T00:00:00.000Z' })
  assert.equal(preview.isEmpty, false)
  assert.ok(preview.markdown.startsWith('# LOUPE — Pinboard lab report\n'))
  assert.ok(preview.markdown.includes('| # | Kind | Lens |'))
  assert.ok(preview.html.startsWith('<!DOCTYPE html>'))
  assert.ok(preview.html.includes('PINBOARD REPORT'))
  assert.equal(preview.mdFilename, 'loupe-pinboard-2026-12-29.md')
  assert.equal(preview.htmlFilename, 'loupe-pinboard-2026-12-29.html')
  assert.equal(preview.title, 'PINBOARD REPORT · 1 CARD')
  assert.equal(preview.cardLabel, '1 CARD')
  assert.equal(preview.emptyMessage, REPORT_PREVIEW_EMPTY_MESSAGE)
})

test('buildReportPreview exposes a clean empty state for an empty board', () => {
  const preview = buildReportPreview([], { generatedAt: '2026-12-29T00:00:00.000Z' })
  assert.equal(preview.isEmpty, true)
  assert.equal(preview.markdown, '')
  assert.equal(preview.html, '')
  assert.equal(preview.title, 'PINBOARD REPORT · 0 CARDS')
  assert.equal(preview.cardLabel, '0 CARDS')
  assert.equal(preview.emptyMessage, REPORT_PREVIEW_EMPTY_MESSAGE)
  assert.equal(preview.mdFilename, 'loupe-pinboard-2026-12-29.md')
  assert.equal(preview.htmlFilename, 'loupe-pinboard-2026-12-29.html')

  const fallback = buildReportPreview([], { generatedAt: 'not a date' })
  assert.match(fallback.mdFilename, /^loupe-pinboard-\d{4}-\d{2}-\d{2}\.md$/)
  assert.match(fallback.htmlFilename, /^loupe-pinboard-\d{4}-\d{2}-\d{2}\.html$/)
})

test('escapePreviewText escapes HTML markup and quotes', () => {
  assert.equal(
    escapePreviewText('<script>alert("x")</script>'),
    '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
  )
  assert.equal(escapePreviewText(`Tom & Jerry's <b>`), 'Tom &amp; Jerry&#39;s &lt;b&gt;')
  assert.equal(escapePreviewText(null), '')
  assert.equal(escapePreviewText(undefined), '')
  assert.equal(escapePreviewText(42), '42')
})

test('report preview keeps hostile card text from becoming markup', () => {
  const pin = makePin({
    title: '<img src=x onerror=alert(1)>',
    note: '<b onmouseover=alert(1)>note</b>',
  })
  const preview = buildReportPreview([pin], { generatedAt: '2026-12-29T00:00:00.000Z' })
  assert.equal(preview.html.includes('<img src=x'), false)
  assert.equal(preview.html.includes('<b onmouseover'), false)
  assert.ok(preview.html.includes('&lt;img src=x onerror=alert(1)&gt;'))
  assert.ok(preview.html.includes('&lt;b onmouseover=alert(1)&gt;note&lt;/b&gt;'))
  // Markdown is rendered as plain text in the modal, so the source keeps it raw.
  assert.ok(preview.markdown.includes('<img src=x onerror=alert(1)>'))
})

test('formatPreviewTitle handles singular, plural and invalid counts', () => {
  assert.equal(formatPreviewTitle(1), 'PINBOARD REPORT · 1 CARD')
  assert.equal(formatPreviewTitle(2), 'PINBOARD REPORT · 2 CARDS')
  assert.equal(formatPreviewTitle(0), 'PINBOARD REPORT · 0 CARDS')
  assert.equal(formatPreviewTitle(Number.NaN), 'PINBOARD REPORT · 0 CARDS')
  assert.equal(formatPreviewTitle(-3), 'PINBOARD REPORT · 0 CARDS')
  assert.equal(formatPreviewTitle(2.9), 'PINBOARD REPORT · 2 CARDS')
})
