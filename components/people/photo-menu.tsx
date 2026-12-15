"use client"

import { useEffect, useRef, useState } from "react"
import { Camera, Crop as CropIcon, ImageUp, Trash2 } from "lucide-react"
import { cropMyPhoto, getMyCrop, removeMyPhoto, uploadMyPhoto, type PhotoResult } from "@/server/actions/photo"
import { PhotoCropDialog } from "@/components/people/photo-crop-dialog"
import { shrinkPhoto } from "@/components/people/photo-shrink"
import { Avatar } from "@/components/ui/avatar"
import { PHOTO_TYPES, type Crop } from "@/lib/photo-crop"
import { cn } from "@/lib/utils"

const FAILED = "Could not reach the server. Check your connection and try again."

// What the crop window is working on: a file just chosen, or the photo already saved
type Editing = { src: string; blob: Blob } | { src: string; version: string; crop: Crop }

/** My own photo. Clicking it offers Change Image, Crop Profile Photo and Remove photo. */
export function PhotoMenu({
  orgSlug,
  name,
  initials,
  image,
  avatarClassName,
  align = "left",
  children,
}: {
  orgSlug: string
  name: string
  initials?: string
  image: string | null
  avatarClassName?: string
  align?: "left" | "center"
  children?: React.ReactNode // drawn on the avatar, for example a status dot
}) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [editing, setEditing] = useState<Editing | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  // When the crop window has closed: back to the photo button, and free the chosen file's memory
  useEffect(() => {
    if (!editing) return
    const button = buttonRef.current
    return () => {
      button?.focus()
      if ("blob" in editing) URL.revokeObjectURL(editing.src)
    }
  }, [editing])

  function toggle() {
    setError("")
    setConfirming(false)
    setOpen((v) => !v)
  }

  async function choose(file: File | undefined) {
    if (!file) return
    setError("")
    setBusy("Opening the picture…")
    try {
      const { blob } = await shrinkPhoto(file)
      setEditing({ src: URL.createObjectURL(blob), blob })
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : FAILED)
    }
    setBusy("")
  }

  async function openCrop() {
    setError("")
    setBusy("Opening your photo…")
    const r = await getMyCrop(orgSlug).catch(() => ({ ok: false, message: FAILED }) as Awaited<ReturnType<typeof getMyCrop>>)
    setBusy("")
    if (!r.ok || !r.crop || !r.version || !r.src) {
      setError(r.message ?? FAILED)
      return
    }
    setEditing({ src: r.src, version: r.version, crop: r.crop })
    setOpen(false)
  }

  async function save(crop: Crop): Promise<string | null> {
    if (!editing) return null
    let r: PhotoResult
    try {
      if ("blob" in editing) {
        const form = new FormData()
        form.set("photo", editing.blob, "photo.jpg")
        form.set("crop", JSON.stringify(crop))
        r = await uploadMyPhoto(orgSlug, form)
      } else {
        r = await cropMyPhoto(orgSlug, editing.version, crop)
      }
    } catch {
      return FAILED
    }
    if (!r.ok) return r.message ?? FAILED
    setEditing(null)
    return null
  }

  async function remove() {
    setError("")
    setBusy("Removing…")
    const r = await removeMyPhoto(orgSlug).catch((): PhotoResult => ({ ok: false, message: FAILED }))
    setBusy("")
    setConfirming(false)
    if (!r.ok) {
      setError(r.message ?? FAILED)
      return
    }
    setOpen(false)
    buttonRef.current?.focus()
  }

  const item =
    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-page disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"

  return (
    <div ref={wrapRef} className={cn("relative w-fit flex-shrink-0", align === "center" && "mx-auto")}>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={image ? "Change your profile photo" : "Add a profile photo"}
        className="group relative block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
      >
        <Avatar name={name} initials={initials} image={image} className={cn("rounded-2xl", avatarClassName)}>
          <span className="absolute inset-0 flex items-center justify-center rounded-[inherit] bg-ink/50 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <Camera className="h-6 w-6" />
          </span>
          {children}
        </Avatar>
      </button>

      <input
        ref={fileRef}
        type="file"
        accept={PHOTO_TYPES.join(",")}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = "" // so the same file can be chosen again
          void choose(file)
        }}
      />

      {open && (
        <div
          className={cn(
            "absolute top-full z-30 mt-2 w-60 rounded-xl border border-line bg-white p-1.5 text-left shadow-xl",
            align === "center" ? "left-1/2 -translate-x-1/2" : "left-0"
          )}
        >
          {confirming ? (
            <div className="p-2">
              <p className="text-sm text-ink">Remove your photo? Your initials will show instead.</p>
              <div className="mt-3 flex gap-2">
                <button type="button" autoFocus disabled={!!busy} onClick={() => setConfirming(false)} className="h-9 flex-1 rounded-lg border border-gray-300 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60">
                  Keep
                </button>
                <button type="button" disabled={!!busy} onClick={remove} className="h-9 flex-1 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <ul aria-label="Profile photo">
              <li>
                <button type="button" autoFocus disabled={!!busy} onClick={() => fileRef.current?.click()} className={item}>
                  <ImageUp className="h-[18px] w-[18px] text-muted" aria-hidden /> Change Image
                </button>
              </li>
              <li>
                <button type="button" disabled={!!busy || !image} onClick={openCrop} className={item}>
                  <CropIcon className="h-[18px] w-[18px] text-muted" aria-hidden /> Crop Profile Photo
                </button>
              </li>
              {image && (
                <li>
                  <button type="button" disabled={!!busy} onClick={() => setConfirming(true)} className={cn(item, "text-red-700")}>
                    <Trash2 className="h-[18px] w-[18px]" aria-hidden /> Remove photo
                  </button>
                </li>
              )}
            </ul>
          )}
          {!confirming && !busy && !error && <p className="px-3 pb-1.5 pt-1 text-xs text-muted">JPG, PNG or WebP, up to 5 MB</p>}
          {busy && <p role="status" className="px-3 pb-1.5 pt-1 text-xs text-muted">{busy}</p>}
          {error && <p role="alert" className="px-3 pb-1.5 pt-1 text-sm text-red-600">{error}</p>}
        </div>
      )}

      {editing && (
        <PhotoCropDialog
          src={editing.src}
          initialCrop={"crop" in editing ? editing.crop : undefined}
          title={"blob" in editing ? "Position your photo" : "Crop your photo"}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
