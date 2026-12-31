import { memo, useEffect, useRef, useState } from 'react'
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_SLIDES } from '../lib/specimens'
import { validateUploadFile } from '../lib/uploadValidation'
import { buildMetadataBadges } from '../lib/metadataBadges'
import type { Specimen } from '../lib/types'

interface Props {
  specimens: Specimen[]
  activeId: string
  onSelect: (id: string) => void
  onUpload: (file: File) => void
  onRemove: (id: string) => void
  busy: boolean
}

const isUploaded = (specimen: Specimen) => specimen.id.startsWith('upload-')

const SlideThumb = memo(function SlideThumb({ specimen }: { specimen: Specimen }) {
  const ref = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = 168
    const h = 96
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.scale(dpr, dpr)
    const scale = Math.max(w / specimen.w, h / specimen.h)
    const sw = w / scale
    const sh = h / scale
    ctx.drawImage(specimen.work, (specimen.w - sw) / 2, (specimen.h - sh) / 2, sw, sh, 0, 0, w, h)
  }, [specimen])

  return <canvas ref={ref} className="slide-thumb" aria-hidden="true" />
})

interface SlideItemProps {
  specimen: Specimen
  active: boolean
  removable: boolean
  onSelect: (id: string) => void
  onRemove: (id: string) => void
}

const SlideItem = memo(function SlideItem({
  specimen,
  active,
  removable,
  onSelect,
  onRemove,
}: SlideItemProps) {
  const metadataBadges = buildMetadataBadges({
    filename: specimen.filename,
    mime: specimen.source?.type,
    width: specimen.nativeWidth,
    height: specimen.nativeHeight,
  })
  return (
    <div className="slide-wrap">
      <button
        type="button"
        className={`slide ${active ? 'is-active' : ''} ${removable ? 'has-remove' : ''}`}
        onClick={() => onSelect(specimen.id)}
        aria-current={active ? 'true' : undefined}
        aria-label={`Select slide ${specimen.filename} — ${specimen.role}`}
      >
        <span className="slide-mount">
          <span className="slide-sprockets" aria-hidden="true" />
          <SlideThumb specimen={specimen} />
          <span className="slide-number mono">{specimen.label.replace('SPECIMEN ', '')}</span>
        </span>
        <span className="slide-meta">
          <span className="slide-name mono">{specimen.filename}</span>
          <span className="slide-role engraved">{specimen.role}</span>
          <span className="slide-badges mono">
            {metadataBadges.badges.map((badge) => (
              <span
                key={badge.id}
                className={`slide-badge slide-badge--${badge.id}`}
                title={badge.title}
              >
                {badge.label}
              </span>
            ))}
          </span>
          <span className="slide-tags mono">
            <span className="tag">CC0</span>
            {specimen.gps ? <span className="tag tag-risk">GPS</span> : null}
            {specimen.forensic ? <span className="tag tag-accent">EDIT</span> : null}
          </span>
        </span>
        <span className="slide-led" aria-hidden="true" />
      </button>
      {removable ? (
        <button
          type="button"
          className="slide-remove"
          onClick={() => onRemove(specimen.id)}
          aria-label={`Remove uploaded slide ${specimen.filename}`}
          title="Remove slide"
        >
          ×
        </button>
      ) : null}
    </div>
  )
})

export default function SlideTray({ specimens, activeId, onSelect, onUpload, onRemove, busy }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [dropError, setDropError] = useState<string | null>(null)
  const uploadCount = specimens.filter(isUploaded).length
  const atLimit = uploadCount >= MAX_UPLOAD_SLIDES

  const acceptFile = (file: File) => {
    const validation = validateUploadFile(file)
    if (!validation.valid) {
      setDropError(validation.message ?? 'FILE REJECTED')
      return
    }
    setDropError(null)
    onUpload(file)
  }

  return (
    <aside className="tray" aria-label="Specimen tray">
      <header className="tray-head">
        <span className="engraved">35MM SLIDE TRAY</span>
        <span className="tray-count mono">{String(specimens.length).padStart(2, '0')}</span>
      </header>

      <div className="tray-list">
        {specimens.map((specimen) => (
          <SlideItem
            key={specimen.id}
            specimen={specimen}
            active={specimen.id === activeId}
            removable={isUploaded(specimen)}
            onSelect={onSelect}
            onRemove={onRemove}
          />
        ))}
      </div>

      <div
        className={`dropzone ${busy ? 'is-busy' : ''} ${dragActive ? 'is-dragover' : ''} ${dropError ? 'has-error' : ''}`}
        aria-busy={busy}
        onDragEnter={(event) => {
          event.preventDefault()
          setDragActive(true)
        }}
        onDragOver={(event) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
          setDragActive(true)
        }}
        onDragLeave={(event) => {
          const next = event.relatedTarget as Node | null
          if (next && event.currentTarget.contains(next)) return
          setDragActive(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragActive(false)
          const file = event.dataTransfer.files?.[0]
          if (!file) {
            setDropError('NO FILE DROPPED · CHOOSE A JPEG / PNG / WEBP')
            return
          }
          acceptFile(file)
        }}
      >
        <button
          type="button"
          className="dropzone-btn"
          onClick={() => inputRef.current?.click()}
          aria-label={`Upload image (JPEG, PNG or WebP, max ${MAX_UPLOAD_BYTES / 1024 / 1024} MB)`}
          aria-describedby="tray-foot-status"
          title={atLimit ? 'Upload limit reached — remove an uploaded slide first' : undefined}
        >
          <span className="dropzone-plus" aria-hidden="true">
            +
          </span>
          <span>
            <span className="engraved">{atLimit ? 'TRAY FULL' : 'DROP IMAGE'}</span>
            <span className="dropzone-sub mono">
              {dragActive
                ? 'RELEASE TO MOUNT'
                : `PNG · JPEG · WEBP · ${MAX_UPLOAD_BYTES / 1024 / 1024} MB MAX`}
            </span>
          </span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Choose an image file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) acceptFile(file)
            event.target.value = ''
          }}
        />
        {dropError ? (
          <p className="dropzone-error mono" role="alert">
            {dropError}
          </p>
        ) : null}
      </div>

      <footer id="tray-foot-status" className={`tray-foot mono ${atLimit ? 'is-limit' : ''}`}>
        {busy
          ? 'MOUNTING…'
          : atLimit
            ? `UPLOAD LIMIT ${uploadCount}/${MAX_UPLOAD_SLIDES} · REMOVE A SLIDE`
            : `LOCAL FILES · ${uploadCount}/${MAX_UPLOAD_SLIDES} UPLOADS`}
      </footer>
    </aside>
  )
}
