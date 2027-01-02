import type { PinCard } from './types'
import { pinLensType } from './pinboardFilter.ts'
import { summarizePinForensics } from './forensicsSummary.ts'
import { pinFingerprint } from './pinboardSort.ts'

/**
 * Pure standalone HTML report generator for pinned cards. Every value is
 * escaped, the stylesheet is inlined and card previews are restricted to
 * embedded raster data URLs, so the file opens without network access and
 * cannot run script from card text.
 */
export interface ReportHtmlOptions {
  generatedAt?: string
  title?: string
}

const SAFE_IMAGE_SRC = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/

function safeImageSrc(png: string): string | null {
  return SAFE_IMAGE_SRC.test(png) ? png : null
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatTimestamp(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return 'UNKNOWN'
  return new Date(timestamp).toISOString()
}

function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? ''
  } catch {
    return ''
  }
}

const REPORT_CSS = [
  '* { box-sizing: border-box; }',
  'html, body { margin: 0; padding: 0; }',
  'body { background: #f4f1e9; color: #14161a; font-family: "Helvetica Neue", Arial, sans-serif; line-height: 1.45; padding: 24px; }',
  '.sheet { max-width: 980px; margin: 0 auto; }',
  '.sheet-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; padding-bottom: 12px; margin-bottom: 18px; border-bottom: 2px solid #14161a; }',
  '.kicker { margin: 0 0 4px; font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 10px; letter-spacing: 0.16em; color: #ff4f00; text-transform: uppercase; }',
  'h1 { margin: 0; font-size: 22px; letter-spacing: 0.04em; }',
  '.meta { margin: 0; font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 10px; letter-spacing: 0.08em; color: #6e6a61; }',
  '.card { background: #ffffff; border: 1px solid #c4c0b6; padding: 16px; margin: 0 0 18px; break-inside: avoid; page-break-inside: avoid; }',
  '.card-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }',
  '.card-index { font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 11px; color: #6e6a61; }',
  '.badge { font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 9px; letter-spacing: 0.1em; padding: 2px 6px; color: #14161a; background: #ffb000; border: 1px solid #c4c0b6; }',
  '.badge.is-report { background: #ff4f00; }',
  '.badge.severity { background: #ffffff; border-color: #14161a; }',
  '.badge.severity.is-review { background: #ffb000; }',
  '.badge.severity.is-flagged { background: #a3241b; color: #ffffff; }',
  '.badge.severity.is-clean { background: #cfe8d4; }',
  '.rationale { margin: -8px 0 12px; font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 9px; letter-spacing: 0.06em; color: #6e6a61; word-break: break-word; }',
  'h2 { margin: 0; font-size: 16px; letter-spacing: 0.02em; }',
  '.subtitle { margin: 0 0 12px; font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 11px; color: #6e6a61; word-break: break-word; }',
  '.preview { display: block; max-width: 100%; height: auto; margin: 0 0 12px; border: 1px solid #d5d0c5; }',
  '.preview-placeholder { margin: 0 0 12px; padding: 24px; text-align: center; font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 10px; letter-spacing: 0.1em; color: #6e6a61; background: #f4f1e9; border: 1px dashed #c4c0b6; }',
  'dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px 16px; margin: 0 0 12px; }',
  'dt { font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 9px; letter-spacing: 0.1em; color: #6e6a61; text-transform: uppercase; }',
  'dd { margin: 2px 0 0; font-size: 12px; word-break: break-word; }',
  '.note { margin: 0 0 12px; padding: 8px 10px; font-size: 12px; background: #fff6e0; border-left: 3px solid #ffb000; white-space: pre-wrap; word-break: break-word; }',
  '.block-label { margin: 12px 0 4px; font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 9px; letter-spacing: 0.1em; color: #6e6a61; text-transform: uppercase; }',
  'pre { margin: 0; padding: 10px; overflow-x: auto; font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 10px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; background: #f4f1e9; border: 1px solid #e0dbd0; }',
  '.empty { padding: 32px; text-align: center; font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; font-size: 11px; color: #6e6a61; border: 1px dashed #c4c0b6; }',
  '@media print {',
  '  @page { margin: 12mm; }',
  '  body { background: #ffffff; padding: 0; }',
  '  .sheet { max-width: none; }',
  '  .card { box-shadow: none; }',
  '  pre { white-space: pre-wrap; }',
  '}',
].join('\n')

function renderCard(pin: PinCard, index: number): string {
  const label = `${String(index + 1).padStart(2, '0')}`
  const kindLabel = pin.kind === 'swatch' ? 'SWATCH' : 'REPORT'
  const summary = summarizePinForensics(pin)
  const fingerprint = pinFingerprint(pin)
  const src = safeImageSrc(pin.png)
  const preview = src
    ? `<img class="preview" src="${escapeHtml(src)}" alt="${escapeHtml(`${pin.title} card preview`)}">`
    : `<div class="preview-placeholder">${escapeHtml(kindLabel)} · NO RASTER PREVIEW</div>`
  const note = pin.note?.trim()
    ? `<p class="block-label">Operator note</p>\n    <p class="note">${escapeHtml(pin.note)}</p>`
    : ''
  return [
    '<article class="card">',
    '  <div class="card-head">',
    `    <span class="card-index">No. ${label}</span>`,
    `    <span class="badge${pin.kind === 'swatch' ? '' : ' is-report'}">${escapeHtml(kindLabel)}</span>`,
    summary
      ? `    <span class="badge severity is-${summary.severity.toLowerCase()}">${escapeHtml(summary.severity.toUpperCase())}</span>`
      : '',
    `    <h2>${escapeHtml(pin.title)}</h2>`,
    '  </div>',
    `  <p class="subtitle">${escapeHtml(pin.subtitle)}</p>`,
    summary ? `  <p class="rationale">${escapeHtml(summary.rationale)}</p>` : '',
    `  ${preview}`,
    '  <dl>',
    `    <div><dt>Kind</dt><dd>${escapeHtml(pin.kind)}</dd></div>`,
    `    <div><dt>Lens</dt><dd>${escapeHtml(pinLensType(pin))}</dd></div>`,
    fingerprint
      ? `    <div><dt>Fingerprint</dt><dd>${escapeHtml(fingerprint)}</dd></div>`
      : '',
    `    <div><dt>Pinned</dt><dd>${escapeHtml(formatTimestamp(pin.createdAt))}</dd></div>`,
    '  </dl>',
    note,
    '  <p class="block-label">CSS custom properties</p>',
    `  <pre>${escapeHtml(pin.css)}</pre>`,
    '  <p class="block-label">Structured reading</p>',
    `  <pre>${escapeHtml(formatJson(pin.json))}</pre>`,
    '</article>',
  ]
    .filter(Boolean)
    .join('\n')
}

export function buildReportHtml(
  pins: readonly PinCard[],
  options: ReportHtmlOptions = {},
): string {
  const generatedAt = options.generatedAt ?? new Date().toISOString()
  const title = options.title ?? 'LOUPE — Pinboard report'
  const cards = pins.length
    ? pins.map((pin, index) => renderCard(pin, index)).join('\n')
    : '<p class="empty">NO PINNED CARDS</p>'
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    `  <title>${escapeHtml(title)}</title>`,
    '  <style>',
    REPORT_CSS,
    '  </style>',
    '</head>',
    '<body>',
    '  <div class="sheet">',
    '    <header class="sheet-head">',
    '      <div>',
    '        <p class="kicker">LOUPE · Optical forensics</p>',
    '        <h1>PINBOARD REPORT</h1>',
    '      </div>',
    `      <p class="meta">${escapeHtml(String(pins.length))} ${pins.length === 1 ? 'CARD' : 'CARDS'} · GENERATED ${escapeHtml(generatedAt)}</p>`,
    '    </header>',
    `    <main>`,
    cards,
    '    </main>',
    '  </div>',
    '</body>',
    '</html>',
    '',
  ].join('\n')
}
