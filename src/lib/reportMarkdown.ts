import type { PinCard } from './types'
import { pinLensType } from './pinboardFilter.ts'
import { pinFingerprint, pinSpecimenName } from './pinboardSort.ts'

/**
 * Pure GitHub-flavored Markdown lab report exporter for pinned cards.
 * Table cells escape pipes, backslashes and line breaks; fenced blocks pick
 * a backtick run longer than anything inside the payload.
 */
export interface ReportMarkdownOptions {
  generatedAt?: string
  title?: string
}

export const MARKDOWN_COLUMNS = [
  '#',
  'Kind',
  'Lens',
  'Title',
  'Specimen',
  'Verdict',
  'Pinned',
  'Note',
] as const

/** Escape one GFM table cell so pipes and newlines cannot break the table. */
export function escapeMarkdownCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value)
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r\n|\r|\n/g, '<br>')
}

/** Render a GFM pipe table with an alignment-free separator row. */
export function markdownTable(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
): string {
  const head = `| ${headers.map(escapeMarkdownCell).join(' | ')} |`
  const separator = `| ${headers.map(() => '---').join(' | ')} |`
  const body = rows.map(
    (row) => `| ${headers.map((_, index) => escapeMarkdownCell(row[index])).join(' | ')} |`,
  )
  return [head, separator, ...body].join('\n')
}

function fencedBlock(language: string, content: string): string {
  const runs = content.match(/`+/g) ?? []
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0)
  const fence = '`'.repeat(Math.max(3, longest + 1))
  const body = content.replace(/\r\n|\r/g, '\n').trimEnd()
  return `${fence}${language}\n${body}\n${fence}`
}

function pinVerdict(pin: PinCard): string {
  const verdict = (pin.json as { verdict?: unknown } | undefined)?.verdict
  if (!verdict || typeof verdict !== 'object') return ''
  const { label, matched } = verdict as { label?: unknown; matched?: unknown }
  if (typeof label === 'string') return label
  if (typeof matched === 'boolean') {
    return matched ? 'SPLICE SIGNATURE DETECTED' : 'NO COMPRESSION ANOMALY'
  }
  return ''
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

function renderCard(pin: PinCard, index: number): string {
  const label = String(index + 1).padStart(2, '0')
  const kindLabel = pin.kind === 'swatch' ? 'SWATCH' : 'REPORT'
  const specimen = pinSpecimenName(pin)
  const fingerprint = pinFingerprint(pin)
  const verdict = pinVerdict(pin)
  const note = pin.note?.trim()
  const fields: Array<[string, string]> = [
    ['Kind', pin.kind],
    ['Lens', pinLensType(pin)],
    ['Specimen', specimen],
    ...(fingerprint ? ([['Fingerprint', fingerprint]] as Array<[string, string]>) : []),
    ['Verdict', verdict],
    ['Pinned', formatTimestamp(pin.createdAt)],
  ]
  const sections = [
    `## Card ${label} · ${pin.title.replace(/\s+/g, ' ').trim() || kindLabel}`,
    markdownTable(['Field', 'Value'], fields),
  ]
  if (note) {
    sections.push('### Operator note', note.replace(/\r\n|\r/g, '\n'))
  }
  sections.push(
    '### CSS custom properties',
    fencedBlock('css', pin.css),
    '### Structured reading',
    fencedBlock('json', formatJson(pin.json)),
  )
  return sections.join('\n\n')
}

export function buildPinboardMarkdown(
  pins: readonly PinCard[],
  options: ReportMarkdownOptions = {},
): string {
  const generatedAt = options.generatedAt ?? new Date().toISOString()
  const title = options.title ?? 'LOUPE — Pinboard lab report'
  const count = pins.length
  const lines = [
    `# ${title}`,
    '',
    `Generated: ${generatedAt} · ${count} ${count === 1 ? 'card' : 'cards'}`,
    '',
  ]
  if (!count) {
    lines.push('No pinned cards.')
    return `${lines.join('\n')}\n`
  }
  const hasFingerprint = pins.some((pin) => pinFingerprint(pin).length > 0)
  const columns = hasFingerprint ? [...MARKDOWN_COLUMNS, 'Fingerprint'] : [...MARKDOWN_COLUMNS]
  const summaryRows = pins.map((pin, index) => [
    String(index + 1).padStart(2, '0'),
    pin.kind,
    pinLensType(pin),
    pin.title,
    pinSpecimenName(pin),
    pinVerdict(pin),
    formatTimestamp(pin.createdAt),
    pin.note ?? '',
    ...(hasFingerprint ? [pinFingerprint(pin)] : []),
  ])
  lines.push(
    '## Pinned readings',
    '',
    markdownTable(columns, summaryRows),
    '',
    pins.map((pin, index) => renderCard(pin, index)).join('\n\n'),
  )
  return `${lines.join('\n')}\n`
}
