import type { PinCard } from './types'
import { buildPinboardMarkdown } from './reportMarkdown.ts'
import { buildReportHtml, escapeHtml } from './reportHtml.ts'

/**
 * Pure data helpers behind `ReportPreviewModal`. The modal renders Markdown as
 * plain text, and these helpers supply the preview text, download payloads,
 * filenames and empty-board state so they can be unit tested without a DOM.
 */
export const REPORT_PREVIEW_EMPTY_MESSAGE =
  'NO PINNED CARDS · PIN A SWATCH OR REPORT TO PREVIEW THE MARKDOWN REPORT'

export interface ReportPreviewOptions {
  generatedAt?: string
}

export interface ReportPreview {
  markdown: string
  html: string
  isEmpty: boolean
  emptyMessage: string
  mdFilename: string
  htmlFilename: string
  title: string
  cardLabel: string
}

/** Escape text for safe HTML interpolation, matching the report exporters. */
export function escapePreviewText(value: unknown): string {
  return escapeHtml(value)
}

export function formatPreviewTitle(count: number): string {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0
  return `PINBOARD REPORT · ${safeCount} ${safeCount === 1 ? 'CARD' : 'CARDS'}`
}

function dateStamp(generatedAt: string): string {
  const parsed = new Date(generatedAt)
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10)
  return parsed.toISOString().slice(0, 10)
}

export function buildReportPreview(
  pins: readonly PinCard[],
  options: ReportPreviewOptions = {},
): ReportPreview {
  const generatedAt = options.generatedAt ?? new Date().toISOString()
  const date = dateStamp(generatedAt)
  const count = pins.length
  const isEmpty = count === 0
  return {
    markdown: isEmpty ? '' : buildPinboardMarkdown(pins, { generatedAt }),
    html: isEmpty ? '' : buildReportHtml(pins, { generatedAt }),
    isEmpty,
    emptyMessage: REPORT_PREVIEW_EMPTY_MESSAGE,
    mdFilename: `loupe-pinboard-${date}.md`,
    htmlFilename: `loupe-pinboard-${date}.html`,
    title: formatPreviewTitle(count),
    cardLabel: `${count} ${count === 1 ? 'CARD' : 'CARDS'}`,
  }
}
