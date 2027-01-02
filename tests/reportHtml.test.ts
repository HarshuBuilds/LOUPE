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

test('buildReportHtml renders optional fingerprints and hides invalid values', () => {
  const print = '0123456789abcdef'
  const html = buildReportHtml([makePin({ fingerprint: print })], {
    generatedAt: '2026-12-29T00:00:00.000Z',
  })
  assert.ok(html.includes(`<dt>Fingerprint</dt><dd>${print}</dd>`))

  const fromJson = buildReportHtml(
    [
      makePin({
        json: {
          kind: 'loupe.report',
          specimen: { name: '03-forensic-edit.jpg', fingerprint: 'fedcba9876543210' },
        },
      }),
    ],
    { generatedAt: '2026-12-29T00:00:00.000Z' },
  )
  assert.ok(fromJson.includes('<dt>Fingerprint</dt><dd>fedcba9876543210</dd>'))

  const invalid = buildReportHtml([makePin({ fingerprint: '<script>alert(1)</script>' })], {
    generatedAt: '2026-12-29T00:00:00.000Z',
  })
  assert.equal(invalid.includes('Fingerprint'), false)
  assert.equal(invalid.includes('<script>alert(1)</script>'), false)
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

test('buildReportHtml rejects unsafe or malformed preview sources', () => {
  const sources = [
    '',
    'data:image/svg+xml;base64,AAAA',
    'data:text/html;base64,AAAA',
    'data:image/png;base64,',
    'data:image/png;base64,AAAA" onerror="alert(1)',
    'https://example.com/card.png',
    'javascript:alert(1)',
  ]
  for (const png of sources) {
    const html = buildReportHtml([makePin({ png })], { generatedAt: '2026-12-29T00:00:00.000Z' })
    assert.equal(html.includes('<img class="preview"'), false)
    assert.ok(html.includes('NO RASTER PREVIEW'))
    assert.equal(html.includes('onerror="alert(1)"'), false)
  }
})

test('buildReportHtml double-escapes entities and survives unserialisable JSON', () => {
  const html = buildReportHtml(
    [
      makePin({
        title: '&lt;script&gt; & "quoted"',
        note: '</p><img src=x onerror=alert(1)>',
        json: { amount: BigInt(1) } as Record<string, unknown>,
      }),
    ],
    { generatedAt: '2026-12-29T00:00:00.000Z' },
  )
  assert.ok(html.includes('&amp;lt;script&amp;gt; &amp; &quot;quoted&quot;'))
  assert.ok(html.includes('&lt;/p&gt;&lt;img src=x onerror=alert(1)&gt;'))
  assert.equal(html.includes('<script>'), false)
  assert.equal(html.includes('<img src=x'), false)
  assert.ok(html.includes('Structured reading'))
})

test('buildReportHtml escapes hostile document titles and numbers every card', () => {
  const html = buildReportHtml(
    [makePin(), makePin({ id: 'pin-2', title: 'SECOND CARD' })],
    {
      generatedAt: '2026-12-29T00:00:00.000Z',
      title: '</title><script>alert(1)</script>',
    },
  )
  assert.ok(html.includes('<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>'))
  assert.ok(html.includes('No. 01'))
  assert.ok(html.includes('No. 02'))
  assert.ok(html.includes('SECOND CARD'))
  assert.equal(html.includes('<script>alert'), false)
})
