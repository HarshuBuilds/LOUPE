import { useEffect, useRef, useState } from 'react'
import type { Specimen, ThemeName } from '../lib/types'
import { copyText, formatBytes } from '../lib/cards'
import { buildLabTelemetry } from '../lib/telemetry'
import type { HistogramChannel } from '../lib/luminanceHistogram'
import MiniHistogram from './MiniHistogram'

interface Props {
  specimen: Specimen | null
  theme: ThemeName
  audioOn: boolean
  shareUrl: string
  onTheme: () => void
  onAudio: () => void
  onUpload: () => void
  onHelp: () => void
  onNotice: (message: string) => void
  onResetWorkspace: () => void
  scanning: boolean
  /** Last ELA pass time for the active specimen, in milliseconds. */
  elaMs: number | null
  /** Active histogram channel mode, cycled by the header toggle or `H`. */
  histogramChannel: HistogramChannel
  onCycleHistogram: () => void
}

export default function TopTelemetryBar({
  specimen,
  theme,
  audioOn,
  shareUrl,
  onTheme,
  onAudio,
  onUpload,
  onHelp,
  onNotice,
  onResetWorkspace,
  scanning,
  elaMs,
  histogramChannel,
  onCycleHistogram,
}: Props) {
  const [linkFeedback, setLinkFeedback] = useState<'copied' | 'failed' | null>(null)
  const [fingerprintCopied, setFingerprintCopied] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const feedbackTimer = useRef<number | null>(null)
  const fingerprintTimer = useRef<number | null>(null)

  useEffect(() => {
    if (!confirmReset) return
    const timer = window.setTimeout(() => setConfirmReset(false), 3000)
    return () => window.clearTimeout(timer)
  }, [confirmReset])

  useEffect(
    () => () => {
      if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current)
      if (fingerprintTimer.current !== null) window.clearTimeout(fingerprintTimer.current)
    },
    [],
  )

  const copyFingerprint = () => {
    if (!specimen?.fingerprint) return
    const value = specimen.fingerprint
    void copyText(value).then((ok) => {
      setFingerprintCopied(ok)
      onNotice(ok ? 'FINGERPRINT COPIED' : 'CLIPBOARD BLOCKED')
      if (fingerprintTimer.current !== null) window.clearTimeout(fingerprintTimer.current)
      fingerprintTimer.current = window.setTimeout(() => setFingerprintCopied(false), 1600)
    })
  }

  const copyLink = () => {
    if (!shareUrl) {
      onNotice('NO LINK AVAILABLE · MOUNT A SPECIMEN FIRST')
      return
    }
    void copyText(shareUrl).then((ok) => {
      setLinkFeedback(ok ? 'copied' : 'failed')
      if (!ok) onNotice('COPY LINK FAILED · CLIPBOARD ACCESS BLOCKED')
      if (feedbackTimer.current !== null) window.clearTimeout(feedbackTimer.current)
      feedbackTimer.current = window.setTimeout(() => setLinkFeedback(null), 1600)
    })
  }
  const exposure = specimen
    ? specimen.exif
        .filter((entry) => ['SENSITIVITY', 'APERTURE', 'SHUTTER'].includes(entry.label))
        .map((entry) => entry.value)
        .join(' · ')
    : '—'
  const telemetry = specimen
    ? buildLabTelemetry({
        nativeWidth: specimen.nativeWidth,
        nativeHeight: specimen.nativeHeight,
        workingWidth: specimen.w,
        workingHeight: specimen.h,
        decodeMs: specimen.decodeMs,
        elaMs,
      })
    : null

  return (
    <header className="topbar">
      <div className="brand">
        <span className={`power-led ${scanning ? 'is-busy' : ''}`} aria-hidden="true" />
        <span className="brand-name">LOUPE</span>
        <span className="brand-sub engraved">OPTICAL LAB 01</span>
      </div>

      <div className="meta-strip">
        {specimen ? (
          <>
            <span className="meta-item">
              <span className="meta-key">SPECIMEN</span>
              <span className="meta-value mono">{specimen.filename}</span>
            </span>
            <span className="meta-sep" aria-hidden="true" />
            <span className="meta-item">
              <span className="meta-key">DIMENSIONS</span>
              <span className="meta-value mono">{telemetry?.dimensions ?? '—'}</span>
            </span>
            <span className="meta-sep" aria-hidden="true" />
            <span className="meta-item">
              <span className="meta-key">FILE SIZE</span>
              <span className="meta-value mono">{formatBytes(specimen.bytes)}</span>
            </span>
            <span className="meta-sep" aria-hidden="true" />
            <span className="meta-item">
              <span className="meta-key">BIT DEPTH</span>
              <span className="meta-value mono">8-BIT</span>
            </span>
            <span className="meta-sep" aria-hidden="true" />
            <span className="meta-item">
              <span className="meta-key">PROCESSING</span>
              <span className="meta-value mono">{telemetry?.processing ?? '—'}</span>
            </span>
            {specimen.fingerprint ? (
              <>
                <span className="meta-sep" aria-hidden="true" />
                <span className="meta-item">
                  <span className="meta-key">FINGERPRINT</span>
                  <button
                    type="button"
                    className={`meta-fingerprint mono${fingerprintCopied ? ' is-copied' : ''}`}
                    onClick={copyFingerprint}
                    aria-label={`Copy dHash fingerprint ${specimen.fingerprint} of ${specimen.filename}`}
                    title="Copy 64-bit dHash fingerprint"
                  >
                    {fingerprintCopied ? 'COPIED' : specimen.fingerprint}
                  </button>
                </span>
              </>
            ) : null}
            <span className="meta-sep" aria-hidden="true" />
            <span className="meta-item meta-item--wide">
              <span className="meta-key">EXPOSURE</span>
              <span className="meta-value mono">{exposure || 'NO EXIF'}</span>
            </span>
            <span className="meta-sep" aria-hidden="true" />
            <MiniHistogram
              lum={specimen.lum}
              source={specimen.work}
              channel={histogramChannel}
              onCycle={onCycleHistogram}
            />
            {specimen.gps ? (
              <>
                <span className="meta-sep" aria-hidden="true" />
                <span className="meta-item">
                  <span className="meta-key">GPS</span>
                  <span className="meta-value mono meta-value--risk">EXPOSED</span>
                </span>
              </>
            ) : null}
          </>
        ) : (
          <span className="meta-item">
            <span className="meta-key">SPECIMEN</span>
            <span className="meta-value mono">{scanning ? 'READING…' : '—'}</span>
          </span>
        )}
      </div>

      <div className="topbar-controls">
        <button
          type="button"
          className="switch"
          aria-pressed={theme === 'daylight'}
          aria-keyshortcuts="T"
          onClick={onTheme}
          title="Toggle daylight studio backlight · shortcut T"
        >
          <span className="switch-track" aria-hidden="true">
            <span className="switch-knob" />
          </span>
          <span className="switch-label engraved">
            {theme === 'daylight' ? 'DAYLIGHT' : 'DARKROOM'}
          </span>
        </button>

        <button
          type="button"
          className="switch"
          aria-pressed={audioOn}
          onClick={onAudio}
          title="Toggle procedural audio"
        >
          <span className="switch-track" aria-hidden="true">
            <span className="switch-knob" />
          </span>
          <span className="switch-label engraved">AUDIO FX</span>
        </button>

        <button
          type="button"
          className={`link-btn mono${linkFeedback === 'copied' ? ' is-copied' : ''}`}
          onClick={copyLink}
          aria-label="Copy deep link to the active specimen and theme"
          title="Copy the current specimen and theme link"
        >
          <span aria-live="polite">
            {linkFeedback === 'copied'
              ? 'Link copied'
              : linkFeedback === 'failed'
                ? 'Copy failed'
                : 'Copy link'}
          </span>
        </button>

        <button
          type="button"
          className={`link-btn reset-workspace-btn mono${confirmReset ? ' is-confirming' : ''}`}
          aria-label={confirmReset ? 'Confirm reset workspace' : 'Reset workspace'}
          title={
            confirmReset
              ? 'Click again to clear pinned cards, uploads, lenses and the URL hash'
              : 'Reset the workspace to the default lab state'
          }
          onClick={() => {
            if (confirmReset) {
              setConfirmReset(false)
              onResetWorkspace()
            } else {
              setConfirmReset(true)
            }
          }}
        >
          <span aria-live="polite">{confirmReset ? 'Confirm reset?' : 'Reset workspace'}</span>
        </button>

        <button
          type="button"
          className="help-btn mono"
          onClick={onHelp}
          aria-label="Keyboard shortcuts"
          aria-haspopup="dialog"
          title="Keyboard shortcuts (?)"
        >
          ?
        </button>

        <button type="button" className="upload-btn" onClick={onUpload}>
          <span aria-hidden="true">+</span> UPLOAD SPECIMEN
        </button>
      </div>
    </header>
  )
}
