import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PinCard } from '../lib/types'
import { MAX_PIN_NOTE_LENGTH, copyText, downloadBlob, downloadPinPng } from '../lib/cards'
import { buildConsolidatedCss, buildPinboardBundle } from '../lib/pinboardExport'
import { importPinboardBundle } from '../lib/pinboardImport'
import { buildReportHtml } from '../lib/reportHtml'
import { buildPinboardCsv } from '../lib/reportCsv'
import { buildPinboardMarkdown } from '../lib/reportMarkdown'
import { summarizePinForensics } from '../lib/forensicsSummary'
import ReportPreviewModal from './ReportPreviewModal'
import {
  PIN_FILTERS,
  filterPins,
  pinFilterCounts,
} from '../lib/pinboardFilter'
import type { PinFilter } from '../lib/pinboardFilter'
import { swatchCardCssSnippet, swatchCardJsonSnippet } from '../lib/swatchSnippet'
import {
  PIN_ORDER_STORAGE_KEY,
  PIN_SORTS,
  applyPinOrder,
  movePin,
  parsePinOrder,
  serializePinOrder,
  sortPins,
} from '../lib/pinboardSort'
import type { PinMoveDirection, PinSort } from '../lib/pinboardSort'

function loadPinOrder(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return []
    return parsePinOrder(window.localStorage.getItem(PIN_ORDER_STORAGE_KEY))
  } catch {
    return []
  }
}

function persistPinOrder(order: readonly string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.setItem(PIN_ORDER_STORAGE_KEY, serializePinOrder(order))
  } catch {
    // Blocked or full storage: the in-memory order still applies.
  }
}

interface Props {
  pins: PinCard[]
  undoCount?: number
  onRemove: (id: string) => void
  onClear: () => void
  onUndo?: () => void
  onDismissUndo?: () => void
  onExportAll: () => void
  onImport: (pins: PinCard[]) => void
  onNote: (id: string, note: string) => void
  onCopy: (message: string) => void
}

interface PinCardItemProps {
  pin: PinCard
  onRemove: (id: string) => void
  onNote: (id: string, note: string) => void
  onCopy: (message: string) => void
  onMove: (id: string, direction: PinMoveDirection) => void
  canMoveUp: boolean
  canMoveDown: boolean
}

const PinCardItem = memo(function PinCardItem({
  pin,
  onRemove,
  onNote,
  onCopy,
  onMove,
  canMoveUp,
  canMoveDown,
}: PinCardItemProps) {
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const summary = useMemo(() => summarizePinForensics(pin), [pin])

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    },
    [],
  )

  const showCopyFeedback = (message: string) => {
    setCopyFeedback(message)
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => setCopyFeedback(null), 1600)
  }

  const copyCss = () => {
    if (pin.kind !== 'swatch') {
      void copyText(pin.css).then((ok) => onCopy(ok ? 'CSS COPIED' : 'CLIPBOARD BLOCKED'))
      return
    }
    const css = swatchCardCssSnippet(pin.json, pin.css)
    void copyText(css).then((ok) => showCopyFeedback(ok ? 'CSS COPIED' : 'CLIPBOARD BLOCKED'))
  }

  const copyJson = () => {
    const payload = pin.kind === 'swatch' ? swatchCardJsonSnippet(pin.json) : JSON.stringify(pin.json, null, 2)
    void copyText(payload).then((ok) => {
      if (pin.kind === 'swatch') showCopyFeedback(ok ? 'JSON COPIED' : 'CLIPBOARD BLOCKED')
      else onCopy(ok ? 'JSON COPIED' : 'CLIPBOARD BLOCKED')
    })
  }

  return (
    <article
      className="pin"
      aria-label={`${pin.kind === 'swatch' ? 'Swatch' : 'Report'} card: ${pin.title}`}
    >
      <div className="pin-tape" aria-hidden="true" />
      {pin.png ? (
        <img className="pin-image" src={pin.png} alt={`${pin.title} card preview`} />
      ) : (
        <div
          className="pin-image pin-image--placeholder"
          role="img"
          aria-label={`${pin.title} metadata card, no raster preview`}
        >
          <span className="engraved">{pin.kind === 'swatch' ? 'SWATCH CARD' : 'REPORT CARD'}</span>
          <span className="mono">{pin.title}</span>
          <span className="engraved">IMPORTED · NO PREVIEW</span>
        </div>
      )}
      <div className="pin-head">
        <span className={`pin-kind ${pin.kind === 'swatch' ? 'is-swatch' : 'is-report'}`}>
          {pin.kind === 'swatch' ? 'SWATCH' : 'REPORT'}
        </span>
        {summary ? (
          <span
            className={`pin-severity is-${summary.severity.toLowerCase()}`}
            title={summary.rationale}
            aria-label={`Forensics severity: ${summary.severity}. ${summary.rationale}`}
          >
            {summary.severity.toUpperCase()}
          </span>
        ) : null}
        <span className="pin-title mono">{pin.title}</span>
        <button
          type="button"
          className="pin-remove"
          onClick={() => onRemove(pin.id)}
          aria-label={`Unpin ${pin.title}`}
          title="Unpin"
        >
          ×
        </button>
      </div>
      <p className="pin-sub mono">{pin.subtitle}</p>
      {summary ? <p className="pin-rationale mono">{summary.rationale}</p> : null}
      <textarea
        className="pin-note-input mono"
        value={pin.note ?? ''}
        onChange={(event) => onNote(pin.id, event.target.value)}
        placeholder="ADD NOTE"
        aria-label={`Note for ${pin.title}`}
        rows={1}
        maxLength={MAX_PIN_NOTE_LENGTH}
        spellCheck={false}
      />
      <div className="pin-actions">
        <button
          type="button"
          className="pin-action pin-move"
          aria-label={`Move ${pin.title} up`}
          title={canMoveUp ? 'Move up' : 'Already first'}
          disabled={!canMoveUp}
          onClick={() => onMove(pin.id, 'up')}
        >
          ↑
        </button>
        <button
          type="button"
          className="pin-action pin-move"
          aria-label={`Move ${pin.title} down`}
          title={canMoveDown ? 'Move down' : 'Already last'}
          disabled={!canMoveDown}
          onClick={() => onMove(pin.id, 'down')}
        >
          ↓
        </button>
        <button
          type="button"
          className="pin-action"
          aria-label={`Download ${pin.title} as PNG`}
          disabled={!pin.png}
          title={pin.png ? 'Download card PNG' : 'Imported card has no raster preview'}
          onClick={() => downloadPinPng(pin)}
        >
          PNG
        </button>
        <button
          type="button"
          className="pin-action"
          aria-label={
            pin.kind === 'swatch'
              ? `Copy :root CSS snippet for ${pin.title}`
              : `Copy CSS for ${pin.title}`
          }
          title={pin.kind === 'swatch' ? 'Copy this palette as a :root CSS block' : 'Copy card CSS'}
          onClick={copyCss}
        >
          CSS
        </button>
        <button
          type="button"
          className="pin-action"
          aria-label={
            pin.kind === 'swatch'
              ? `Copy JSON snippet for ${pin.title}`
              : `Copy JSON for ${pin.title}`
          }
          title={pin.kind === 'swatch' ? 'Copy this palette as a JSON snippet' : 'Copy card JSON'}
          onClick={copyJson}
        >
          JSON
        </button>
      </div>
      {pin.kind === 'swatch' && copyFeedback ? (
        <span className="pin-copy-feedback mono" role="status" aria-live="polite">
          {copyFeedback}
        </span>
      ) : null}
    </article>
  )
})

export default function Pinboard({
  pins,
  undoCount = 0,
  onRemove,
  onClear,
  onUndo,
  onDismissUndo,
  onExportAll,
  onImport,
  onNote,
  onCopy,
}: Props) {
  const [confirming, setConfirming] = useState(false)
  const [filter, setFilter] = useState<PinFilter>('all')
  const [sort, setSort] = useState<PinSort>('newest')
  const [query, setQuery] = useState('')
  const [manualOrder, setManualOrder] = useState<string[]>(loadPinOrder)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [importNote, setImportNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const importInputRef = useRef<HTMLInputElement | null>(null)

  // The clear control guards against a mis-click: a first press arms it and the
  // second clears the board. Leaving it alone disarms it again.
  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(false), 3000)
    return () => window.clearTimeout(timer)
  }, [confirming])

  useEffect(() => {
    setConfirming(false)
  }, [pins.length])

  useEffect(() => {
    if (!importNote) return
    const timer = window.setTimeout(() => setImportNote(null), 7000)
    return () => window.clearTimeout(timer)
  }, [importNote])

  useEffect(() => {
    if (pins.length > 0) return
    if (filter !== 'all') setFilter('all')
    if (sort !== 'newest') setSort('newest')
    if (query) setQuery('')
  }, [pins.length, filter, sort, query])

  const counts = useMemo(() => pinFilterCounts(pins), [pins])
  const orderedPins = useMemo(
    () => (sort === 'manual' ? applyPinOrder(pins, manualOrder) : sortPins(pins, sort)),
    [pins, sort, manualOrder],
  )
  const visiblePins = useMemo(
    () => filterPins(orderedPins, filter, query),
    [orderedPins, filter, query],
  )

  const reorderPin = useCallback(
    (id: string, direction: PinMoveDirection) => {
      const moved = movePin(orderedPins, id, direction)
      if (moved.every((pin, index) => pin.id === orderedPins[index]?.id)) {
        if (sort !== 'manual') setSort('manual')
        return
      }
      const nextOrder = moved.map((pin) => pin.id)
      setManualOrder(nextOrder)
      persistPinOrder(nextOrder)
      setSort('manual')
    },
    [orderedPins, sort],
  )
  const filterLabel = PIN_FILTERS.find((option) => option.id === filter)?.label ?? 'FILTERED'
  const normalizedQuery = query.trim()
  const cardCount = `${pins.length} pinned ${pins.length === 1 ? 'card' : 'cards'}`

  const closePreview = useCallback(() => setPreviewOpen(false), [])
  const resetFilters = () => {
    setFilter('all')
    setQuery('')
  }

  const exportJsonBundle = () => {
    const bundle = buildPinboardBundle(pins)
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    downloadBlob(blob, `loupe-pinboard-${bundle.exportedAt.slice(0, 10)}.json`)
    onCopy(`PINBOARD JSON BUNDLE EXPORTED · ${pins.length} ${pins.length === 1 ? 'CARD' : 'CARDS'}`)
  }

  const copyConsolidatedCss = () => {
    const css = buildConsolidatedCss(pins)
    void copyText(css).then((ok) => onCopy(ok ? 'CONSOLIDATED CSS COPIED' : 'CLIPBOARD BLOCKED'))
  }

  const exportHtmlReport = () => {
    const html = buildReportHtml(pins)
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    downloadBlob(blob, `loupe-pinboard-${new Date().toISOString().slice(0, 10)}.html`)
    onCopy(`PINBOARD HTML REPORT EXPORTED · ${pins.length} ${pins.length === 1 ? 'CARD' : 'CARDS'}`)
  }

  const exportCsvReport = () => {
    const csv = buildPinboardCsv(pins)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    downloadBlob(blob, `loupe-pinboard-${new Date().toISOString().slice(0, 10)}.csv`)
    onCopy(`PINBOARD CSV EXPORTED · ${pins.length} ${pins.length === 1 ? 'CARD' : 'CARDS'}`)
  }

  const copyMarkdownReport = () => {
    const markdown = buildPinboardMarkdown(pins)
    void copyText(markdown).then((ok) =>
      onCopy(ok ? 'MARKDOWN REPORT COPIED' : 'CLIPBOARD BLOCKED'),
    )
  }

  const exportMarkdownReport = () => {
    const markdown = buildPinboardMarkdown(pins)
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    downloadBlob(blob, `loupe-pinboard-${new Date().toISOString().slice(0, 10)}.md`)
    onCopy(`PINBOARD MARKDOWN EXPORTED · ${pins.length} ${pins.length === 1 ? 'CARD' : 'CARDS'}`)
  }

  const importBundleFile = async (file: File) => {
    let raw: string
    try {
      raw = await file.text()
    } catch {
      setImportNote({ tone: 'error', text: 'IMPORT FAILED · FILE COULD NOT BE READ' })
      return
    }
    const result = importPinboardBundle(raw, pins)
    if (!result.ok) {
      setImportNote({ tone: 'error', text: `IMPORT FAILED · ${result.error ?? 'INVALID BUNDLE'}` })
      return
    }
    if (result.pins.length > 0) onImport(result.pins)
    const parts: string[] = []
    if (result.pins.length > 0) {
      parts.push(`IMPORTED ${result.pins.length} ${result.pins.length === 1 ? 'CARD' : 'CARDS'}`)
    } else {
      parts.push('NO NEW CARDS IMPORTED')
    }
    if (result.duplicates > 0) {
      parts.push(`${result.duplicates} DUPLICATE${result.duplicates === 1 ? '' : 'S'} SKIPPED`)
    }
    if (result.skipped > 0) {
      parts.push(`${result.skipped} INVALID ${result.skipped === 1 ? 'ENTRY' : 'ENTRIES'} SKIPPED`)
    }
    setImportNote({ tone: result.pins.length > 0 ? 'ok' : 'error', text: parts.join(' · ') })
  }

  return (
    <aside className="pinboard" aria-label="Pinned swatch and report cards">
      <header className="pinboard-head">
        <span className="engraved">PINBOARD OUTPUTS</span>
        <span
          className="mono pinboard-count"
          role="status"
          aria-label={`${pins.length} pinned ${pins.length === 1 ? 'card' : 'cards'}`}
        >
          {String(pins.length).padStart(2, '0')}
        </span>
      </header>

      {pins.length > 0 ? (
        <div className="pin-controls">
          <div className="pin-search" role="search">
            <input
              type="search"
              className="pin-search-input mono"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="SEARCH PINS"
              aria-label="Search pinned cards by specimen name, verdict, hex text, or note"
              spellCheck={false}
              autoComplete="off"
            />
            {query ? (
              <button
                type="button"
                className="pin-search-clear mono"
                onClick={() => setQuery('')}
                aria-label="Clear pinboard search"
                title="Clear search"
              >
                ×
              </button>
            ) : null}
          </div>
          <select
            className="pin-sort mono"
            value={sort}
            onChange={(event) => setSort(event.target.value as PinSort)}
            aria-label="Sort pinned cards"
            title="Sort pinned cards"
          >
            {PIN_SORTS.map((option) => (
              <option key={option.id} value={option.id}>
                SORT · {option.label}
              </option>
            ))}
          </select>
          <div className="pin-filters" role="group" aria-label="Filter pinned cards by lens type">
            {PIN_FILTERS.map((option) => {
              const active = filter === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`pin-filter-chip mono${active ? ' is-on' : ''}`}
                  aria-label={`Show ${option.label.toLowerCase()} cards (${counts[option.id]})`}
                  aria-pressed={active}
                  onClick={() => setFilter(option.id)}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {importNote ? (
        <div
          className={`pin-import-note mono ${importNote.tone === 'error' ? 'is-error' : 'is-ok'}`}
          role="status"
          aria-live="polite"
        >
          {importNote.text}
        </div>
      ) : null}

      {undoCount > 0 && onUndo ? (
        <div className="pinboard-undo" role="status" aria-live="polite">
          <span className="pinboard-undo-text mono">
            {undoCount} {undoCount === 1 ? 'CARD' : 'CARDS'} CLEARED
          </span>
          <button
            type="button"
            className="pin-undo-btn mono"
            onClick={onUndo}
            aria-label={`Undo clear and restore ${undoCount} pinned ${undoCount === 1 ? 'card' : 'cards'}`}
          >
            UNDO
          </button>
          {onDismissUndo ? (
            <button
              type="button"
              className="pin-undo-dismiss"
              onClick={onDismissUndo}
              aria-label="Dismiss pinboard undo banner"
              title="Dismiss"
            >
              ×
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="pinboard-list">
        {visiblePins.length === 0 ? (
          <div className="pinboard-empty">
            <span className="pinboard-empty-mark" aria-hidden="true">
              ▤
            </span>
            {pins.length === 0 ? (
              <>
                <p className="engraved">NO PINNED CARDS YET</p>
                <p className="mono">
                  PRESS P OR CLICK A LENS CARD BUTTON (SWATCH / REPORT) TO PIN AN OUTPUT HERE.
                </p>
              </>
            ) : normalizedQuery ? (
              <>
                <p className="engraved">NO MATCHING PLATES</p>
                <p className="mono">
                  NO PINNED CARD MATCHES "{normalizedQuery.toUpperCase()}". CLEAR THE SEARCH OR
                  PICK ANOTHER LENS FILTER.
                </p>
                <button
                  type="button"
                  className="pin-reset-btn mono"
                  onClick={resetFilters}
                  aria-label="Reset pinboard search and filters"
                  title="Show every pinned card again"
                >
                  RESET FILTERS
                </button>
              </>
            ) : (
              <>
                <p className="engraved">NO {filterLabel} PLATES</p>
                <p className="mono">CHOOSE ALL TO SEE EVERY PINNED OUTPUT.</p>
                <button
                  type="button"
                  className="pin-reset-btn mono"
                  onClick={resetFilters}
                  aria-label="Reset pinboard search and filters"
                  title="Show every pinned card again"
                >
                  RESET FILTERS
                </button>
              </>
            )}
          </div>
        ) : (
          visiblePins.map((pin) => {
            const orderIndex = orderedPins.findIndex((candidate) => candidate.id === pin.id)
            return (
              <PinCardItem
                key={pin.id}
                pin={pin}
                onRemove={onRemove}
                onNote={onNote}
                onCopy={onCopy}
                onMove={reorderPin}
                canMoveUp={orderIndex > 0}
                canMoveDown={orderIndex >= 0 && orderIndex < orderedPins.length - 1}
              />
            )
          })
        )}
      </div>

      <footer className="pinboard-foot">
        <div className="pin-bulk">
          {pins.length > 0 ? (
            <>
              <button
                type="button"
                className="pin-bulk-btn mono"
                onClick={exportJsonBundle}
                aria-label={`Export all pinned cards as one JSON bundle (${pins.length})`}
                title="Download all pinned cards as one structured JSON bundle"
              >
                EXPORT JSON
              </button>
              <button
                type="button"
                className="pin-bulk-btn mono"
                onClick={copyConsolidatedCss}
                aria-label={`Copy consolidated CSS custom properties for ${cardCount}`}
                title="Copy one :root CSS custom-property block for every pinned card"
              >
                COPY ALL CSS
              </button>
              <button
                type="button"
                className="pin-bulk-btn mono"
                onClick={exportHtmlReport}
                aria-label={`Export all pinned cards as a standalone HTML report (${pins.length})`}
                title="Download a self-contained, print-friendly HTML report"
              >
                EXPORT HTML
              </button>
              <button
                type="button"
                className="pin-bulk-btn mono"
                onClick={exportCsvReport}
                aria-label={`Export all pinned cards as a CSV spreadsheet (${pins.length})`}
                title="Download pinned readings as an RFC-4180 CSV file"
              >
                EXPORT CSV
              </button>
              <button
                type="button"
                className="pin-bulk-btn mono"
                onClick={() => setPreviewOpen(true)}
                aria-label={`Preview Markdown lab report for ${cardCount}`}
                title="Preview the generated Markdown lab report in-app"
              >
                PREVIEW MD
              </button>
              <button
                type="button"
                className="pin-bulk-btn mono"
                onClick={copyMarkdownReport}
                aria-label={`Copy a Markdown lab report for ${cardCount}`}
                title="Copy pinned readings as a GitHub-flavored Markdown lab report"
              >
                COPY MD
              </button>
              <button
                type="button"
                className="pin-bulk-btn mono"
                onClick={exportMarkdownReport}
                aria-label={`Export all pinned cards as a Markdown lab report (${pins.length})`}
                title="Download pinned readings as a GitHub-flavored Markdown lab report"
              >
                EXPORT MD
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="pin-bulk-btn mono"
            onClick={() => importInputRef.current?.click()}
            aria-label="Import pinboard cards from a LOUPE JSON bundle"
            title="Reload a previously exported LOUPE JSON bundle"
          >
            IMPORT JSON
          </button>
        </div>
        {pins.length > 0 ? (
          <button
            type="button"
            className={`pin-clear ${confirming ? 'is-confirming' : ''}`}
            onClick={() => {
              if (confirming) {
                setConfirming(false)
                onClear()
              } else {
                setConfirming(true)
              }
            }}
            aria-label={confirming ? `Confirm clear all ${cardCount}` : `Clear all ${cardCount}`}
            title={confirming ? 'Click again to clear the pinboard' : 'Clear all pinned cards'}
          >
            {confirming ? 'CONFIRM CLEAR?' : 'CLEAR ALL'}
          </button>
        ) : null}
        <button
          type="button"
          className="zip-btn"
          onClick={onExportAll}
          aria-label={
            pins.length
              ? `Export all pinned cards as ZIP (${pins.length})`
              : 'Export all pinned cards as ZIP'
          }
          disabled={pins.length === 0}
        >
          EXPORT ALL ZIP
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void importBundleFile(file)
            event.target.value = ''
          }}
        />
      </footer>
      <ReportPreviewModal
        open={previewOpen}
        pins={pins}
        onClose={closePreview}
        onNotice={onCopy}
      />
    </aside>
  )
}
