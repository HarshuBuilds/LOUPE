import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PinCard } from '../lib/types'
import { copyText, downloadBlob } from '../lib/cards'
import { buildReportPreview } from '../lib/reportPreview'

interface Props {
  open: boolean
  pins: readonly PinCard[]
  onClose: () => void
  onNotice?: (message: string) => void
}

/**
 * In-app preview of the generated Markdown pinboard report. Focus moves to the
 * close control, Tab stays inside the dialog, Escape dismisses it and returns
 * focus to the trigger. Copy and download actions use the same generators as
 * the pinboard bulk exports.
 */
export default function ReportPreviewModal({ open, pins, onClose, onNotice }: Props) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const restoreRef = useRef<HTMLElement | null>(null)
  const feedbackTimer = useRef<number | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const preview = useMemo(() => buildReportPreview(pins), [pins])

  useEffect(() => {
    if (!open) return
    restoreRef.current = document.activeElement as HTMLElement | null
    closeRef.current?.focus()

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => !element.hasAttribute('disabled'))
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      restoreRef.current?.focus?.()
    }
  }, [open, onClose])

  useEffect(
    () => () => {
      if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current)
    },
    [],
  )

  if (!open) return null

  const showFeedback = (message: string) => {
    setFeedback(message)
    if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current)
    feedbackTimer.current = window.setTimeout(() => setFeedback(null), 1800)
  }

  const copyMarkdown = () => {
    void copyText(preview.markdown).then((ok) => {
      showFeedback(ok ? 'MARKDOWN COPIED' : 'CLIPBOARD BLOCKED')
      onNotice?.(ok ? 'MARKDOWN REPORT COPIED' : 'CLIPBOARD BLOCKED')
    })
  }

  const downloadMarkdown = () => {
    const blob = new Blob([preview.markdown], { type: 'text/markdown;charset=utf-8' })
    downloadBlob(blob, preview.mdFilename)
    showFeedback('MD DOWNLOADED')
    onNotice?.(`PINBOARD MARKDOWN EXPORTED · ${preview.cardLabel}`)
  }

  const downloadHtml = () => {
    const blob = new Blob([preview.html], { type: 'text/html;charset=utf-8' })
    downloadBlob(blob, preview.htmlFilename)
    showFeedback('HTML DOWNLOADED')
    onNotice?.(`PINBOARD HTML REPORT EXPORTED · ${preview.cardLabel}`)
  }

  return createPortal(
    <div className="sheet-backdrop report-preview-backdrop" onClick={onClose}>
      <div
        ref={panelRef}
        className="report-preview"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-preview-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sheet-head">
          <h2 className="sheet-title engraved" id="report-preview-title">
            {preview.title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="sheet-close"
            onClick={onClose}
            aria-label="Close report preview"
            title="Close report preview (Escape)"
          >
            ×
          </button>
        </header>

        {preview.isEmpty ? (
          <p className="report-preview-empty mono" role="status">
            {preview.emptyMessage}
          </p>
        ) : (
          <>
            <pre
              className="report-preview-code mono"
              tabIndex={0}
              aria-label="Markdown report preview"
            >
              {preview.markdown}
            </pre>
            <div className="report-preview-actions">
              <button
                type="button"
                className="report-preview-action mono"
                onClick={copyMarkdown}
                aria-label="Copy Markdown report"
                title="Copy the Markdown report to the clipboard"
              >
                COPY
              </button>
              <button
                type="button"
                className="report-preview-action mono"
                onClick={downloadMarkdown}
                aria-label="Download Markdown report"
                title="Download the report as a .md file"
              >
                DOWNLOAD MD
              </button>
              <button
                type="button"
                className="report-preview-action mono"
                onClick={downloadHtml}
                aria-label="Download HTML report"
                title="Download the report as a .html file"
              >
                DOWNLOAD HTML
              </button>
              {feedback ? (
                <span className="report-preview-feedback" role="status" aria-live="polite">
                  {feedback}
                </span>
              ) : null}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
