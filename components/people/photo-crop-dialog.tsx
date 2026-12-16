"use client"

import { useEffect, useRef, useState } from "react"
import { Minus, Plus, X } from "lucide-react"
import { centredCrop, clampCrop, moveCrop, resizeCrop, MIN_CROP_SIZE, type Crop } from "@/lib/photo-crop"

const STAGE = 288 // px, the side of the crop area
const ZOOM_MAX = 1 / MIN_CROP_SIZE

/**
 * Choose the part of a picture to show. Drag (mouse or touch) or use the arrow keys to move;
 * pinch, scroll, the slider or + and - to zoom. onSave returns a message when saving failed.
 */
export function PhotoCropDialog({
  src,
  initialCrop,
  title,
  onSave,
  onClose,
}: {
  src: string
  initialCrop?: Crop
  title: string
  onSave: (crop: Crop) => Promise<string | null>
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const [picture, setPicture] = useState<{ width: number; height: number } | null>(null)
  const [crop, setCrop] = useState<Crop>(initialCrop ?? { x: 0, y: 0, size: 1 })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  // The browser's own modal: keeps focus inside, makes the page behind inactive, closes with Escape
  useEffect(() => {
    const d = dialogRef.current
    d?.showModal()
    const before = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      d?.close()
      document.body.style.overflow = before
    }
  }, [])

  // Scroll to zoom. Added by hand because React's wheel listener cannot stop the page scrolling.
  useEffect(() => {
    const el = stageRef.current
    if (!el || !picture) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setCrop((c) => resizeCrop(c, c.size * Math.exp(e.deltaY * 0.0015), picture.width, picture.height))
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [picture])

  // Screen pixels per picture pixel
  const scale = picture ? STAGE / (crop.size * Math.min(picture.width, picture.height)) : 1

  function onPointerMove(e: React.PointerEvent) {
    const from = pointers.current.get(e.pointerId)
    if (!from || !picture || saving) return
    const to = { x: e.clientX, y: e.clientY }
    const { width, height } = picture
    const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1]
    pointers.current.set(e.pointerId, to)
    const unit = STAGE / Math.min(width, height)
    // With two fingers the picture follows their middle, so each finger counts for half
    const share = other ? 0.5 : 1
    const before = other ? Math.hypot(from.x - other.x, from.y - other.y) : 0
    const after = other ? Math.hypot(to.x - other.x, to.y - other.y) : 0
    setCrop((c) => {
      const s = unit / c.size
      const moved = moveCrop(c, (-(to.x - from.x) * share) / s, (-(to.y - from.y) * share) / s, width, height)
      return before > 0 && after > 0 ? resizeCrop(moved, moved.size * (before / after), width, height) : moved
    })
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!picture || saving) return
    const { width, height } = picture
    const step = (e.shiftKey ? 40 : 10) / scale
    const move: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    if (move[e.key]) setCrop((c) => moveCrop(c, ...move[e.key], width, height))
    else if (e.key === "+" || e.key === "=") setCrop((c) => resizeCrop(c, c.size / 1.1, width, height))
    else if (e.key === "-") setCrop((c) => resizeCrop(c, c.size * 1.1, width, height))
    else return
    e.preventDefault()
  }

  const zoomTo = (zoom: number) => picture && setCrop((c) => resizeCrop(c, 1 / zoom, picture.width, picture.height))

  async function save() {
    setError("")
    setSaving(true)
    const message = await onSave(crop)
    // On success the parent closes this window
    if (message) {
      setError(message)
      setSaving(false)
    }
  }

  const drop = (e: React.PointerEvent) => pointers.current.delete(e.pointerId)

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="photo-crop-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!saving) onClose()
      }}
      className="m-auto w-[calc(100vw-2rem)] max-w-sm rounded-2xl bg-white p-5 text-left text-ink shadow-xl backdrop:bg-ink/40"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="photo-crop-title" className="text-base font-semibold text-ink">{title}</h2>
          <p id="photo-crop-help" className="text-sm text-muted">Drag to move. Use the slider to zoom.</p>
        </div>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-muted hover:bg-page disabled:opacity-60">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="mt-4 flex justify-center">
        <div
          ref={stageRef}
          role="application"
          tabIndex={0}
          aria-label="Photo position. Use the arrow keys to move, plus and minus to zoom."
          aria-describedby="photo-crop-help"
          onKeyDown={onKeyDown}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          }}
          onPointerMove={onPointerMove}
          onPointerUp={drop}
          onPointerCancel={drop}
          style={{ width: STAGE, height: STAGE }}
          className="relative flex-shrink-0 cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-page focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand active:cursor-grabbing"
        >
          {/* A plain img: it is a local file or a private photo, positioned by hand */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt=""
            draggable={false}
            onLoad={(e) => {
              const { naturalWidth: width, naturalHeight: height } = e.currentTarget
              setPicture({ width, height })
              setCrop(initialCrop ? clampCrop(initialCrop, width, height) : centredCrop(width, height))
            }}
            onError={() => setError("The picture could not be loaded. Close this window and try again.")}
            style={
              picture
                ? {
                    width: picture.width * scale,
                    height: picture.height * scale,
                    left: -crop.x * picture.width * scale,
                    top: -crop.y * picture.height * scale,
                  }
                : { opacity: 0 }
            }
            className="pointer-events-none absolute max-w-none"
          />
          {/* Lists show the photo as a circle */}
          <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(10,39,53,0.35)] ring-2 ring-white/80" />
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button type="button" disabled={!picture || saving} onClick={() => zoomTo(Math.max(1, 1 / crop.size - 0.25))} aria-label="Zoom out" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-page disabled:opacity-60">
          <Minus className="h-4 w-4" aria-hidden />
        </button>
        <input
          type="range"
          min={1}
          max={ZOOM_MAX}
          step={0.01}
          value={1 / crop.size}
          disabled={!picture || saving}
          onChange={(e) => zoomTo(Number(e.target.value))}
          aria-label="Zoom"
          aria-valuetext={`${Math.round(100 / crop.size)}%`}
          className="h-9 min-w-0 flex-1 accent-brand"
        />
        <button type="button" disabled={!picture || saving} onClick={() => zoomTo(Math.min(ZOOM_MAX, 1 / crop.size + 0.25))} aria-label="Zoom in" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-page disabled:opacity-60">
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}

      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60">
          Cancel
        </button>
        <button type="button" onClick={save} disabled={!picture || saving} className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
          {saving ? "Saving…" : "Save photo"}
        </button>
      </div>
    </dialog>
  )
}
