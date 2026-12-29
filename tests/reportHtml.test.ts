import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildReportHtml, escapeHtml } from '../src/lib/reportHtml.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    lensType: 'ela',
    title: 'SPLICE FOUND',
    subtitle: '03-forensic-edit.jpg · Δ 6.4% · 22× · Q75',
    note: 'sunlit plate',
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

test('escapeHtml escapes markup and attribute characters', () => {
  assert.equal(
    escapeHtml(`<a href="x" title='y'>&`),
    '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;',
  )
  assert.equal(escapeHtml(null), '')
  assert.equal(escapeHtml(undefined), '')
  assert.equal(escapeHtml(42), '42')
})

test('buildReportHtml renders a self-contained print-friendly document', () => {
  const html = buildReportHtml([makePin()], { generatedAt: '2026-12-29T00:00:00.000Z' })
  assert.ok(html.startsWith('<!DOCTYPE html>'))
  assert.ok(html.includes('<meta charset="utf-8">'))
  assert.ok(html.includes('<style>'))
  assert.ok(html.includes('@media print'))
  assert.ok(html.includes('page-break-inside: avoid'))
  assert.ok(html.includes('src="data:image/png;base64,AAAA"'))
  assert.ok(html.includes('SPLICE FOUND'))
  assert.ok(html.includes('03-forensic-edit.jpg'))
  assert.ok(html.includes('2026-12-29T00:00:00.000Z'))
  assert.ok(html.includes('Operator note'))
  assert.ok(html.includes('sunlit plate'))
  assert.ok(html.includes('--report-gain: 22;'))
  assert.ok(html.includes('1 CARD'))
  assert.equal(html.includes('<link'), false)
  assert.equal(html.includes('src="http'), false)
})

test('buildReportHtml escapes hostile card fields and rejects unsafe previews', () => {
  const pin = makePin({
    title: '<img src=x onerror=alert(1)>',
    subtitle: '"><script>alert(1)</script>',
    note: '<b onmouseover=alert(1)>note</b>',
    css: '</style><script>alert("css")</script>',
    json: { verdict: { label: '</pre><script>alert(1)</script>' } },
    png: 'javascript:alert(1)',
  })
  const html = buildReportHtml([pin], { generatedAt: '2026-12-29T00:00:00.000Z' })
  assert.equal(html.includes('<script>alert'), false)
  assert.equal(html.includes('</style><script'), false)
  assert.equal(html.includes('javascript:alert'), false)
  assert.equal(html.includes('<img class="preview"'), false)
  assert.equal(html.includes('<b onmouseover'), false)
  assert.ok(html.includes('NO RASTER PREVIEW'))
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'))
  assert.ok(html.includes('&lt;b onmouseover=alert(1)&gt;note&lt;/b&gt;'))
  assert.ok(html.includes('&lt;/style&gt;&lt;script&gt;'))
})

test('buildReportHtml handles an empty board and custom titles', () => {
  const html = buildReportHtml([], {
    generatedAt: '2026-12-29T00:00:00.000Z',
    title: 'LAB <REPORT>',
  })
  assert.ok(html.includes('0 CARDS'))
  assert.ok(html.includes('NO PINNED CARDS'))
  assert.ok(html.includes('<title>LAB &lt;REPORT&gt;</title>'))
})
