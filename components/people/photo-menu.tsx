"use client"

import { useEffect, useRef, useState } from "react"
import { Camera, Crop as CropIcon, Pencil, Trash2, X } from "lucide-react"
import { cropMyPhoto, getMyCrop, removeMyPhoto, uploadMyPhoto, type PhotoResult } from "@/server/actions/photo"
import { PhotoCropDialog } from "@/components/people/photo-crop-dialog"
import { shrinkPhoto } from "@/components/people/photo-shrink"
import { Avatar } from "@/components/ui/avatar"
import { PHOTO_TYPES, type Crop } from "@/lib/photo-crop"
import { cn } from "@/lib/utils"

const FAILED = "Could not reach the server. Check your connection and try again."

// What the crop window is working on: a file just chosen, or the photo already saved
type Editing = { src: string; blob: Blob } | { src: string; version: string; crop: Crop }

/** My own photo. Clicking it opens it large, with Change Image, Crop Profile Photo and Remove photo. */
export function PhotoMenu({
  orgSlug,
  code,
  name,
  initials,
  image,
  avatarClassName,
  align = "left",
  children,
}: {
  orgSlug: string
  code: string // employee ID, shown in front of the name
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
  const dialogRef = useRef<HTMLDialogElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // The browser's own modal: keeps focus inside, and closes with Escape
  useEffect(() => {
    const d = dialogRef.current
    if (!open || !d) return
    const button = buttonRef.current
    d.showModal()
    return () => {
      d.close()
      button?.focus() // the window is already gone from the page, so the browser does not do this itself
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

  function show() {
    setError("")
    setConfirming(false)
    setOpen(true)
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
  }

  const action =
    "inline-flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-brand bg-white px-3 text-sm font-semibold text-brand hover:bg-brand-tint disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white"

  return (
    <div className={cn("relative w-fit flex-shrink-0", align === "center" && "mx-auto")}>
      <button
        ref={buttonRef}
        type="button"
        onClick={show}
        aria-haspopup="dialog"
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

      {open && (
        <dialog
          ref={dialogRef}
          aria-label="Profile photo"
          onCancel={(e) => {
            e.preventDefault()
            if (!busy) setOpen(false)
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setOpen(false) // a click outside the window
          }}
          className="m-auto w-[calc(100vw-2rem)] max-w-md rounded-2xl bg-white text-center text-ink shadow-xl backdrop:bg-ink/40"
        >
          <div className="p-5">
            <div className="flex justify-end">
              <button type="button" disabled={!!busy} onClick={() => setOpen(false)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-page disabled:opacity-60">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <Avatar name={name} initials={initials} image={image} className="mx-auto h-64 w-64 rounded-2xl text-6xl" />
            <p className="mt-4 break-words text-base">
              <span className="text-muted">{code} - </span>
              <span className="font-semibold">{name}</span>
            </p>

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

            {confirming ? (
              <div className="mt-4">
                <p className="text-sm">Remove your photo? Your initials will show instead.</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" autoFocus disabled={!!busy} onClick={() => setConfirming(false)} className="h-10 flex-1 rounded-lg border border-gray-300 text-sm font-semibold hover:bg-page disabled:opacity-60">
                    Keep
                  </button>
                  <button type="button" disabled={!!busy} onClick={remove} className="h-10 flex-1 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" autoFocus disabled={!!busy} onClick={() => fileRef.current?.click()} className={action}>
                    <Pencil className="h-4 w-4" aria-hidden /> Change Image
                  </button>
                  <button type="button" disabled={!!busy || !image} onClick={openCrop} className={action}>
                    <CropIcon className="h-4 w-4" aria-hidden /> Crop Profile Photo
                  </button>
                </div>
                {image && (
                  <button type="button" disabled={!!busy} onClick={() => setConfirming(true)} className="mt-2 inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
                    <Trash2 className="h-4 w-4" aria-hidden /> Remove photo
                  </button>
                )}
              </>
            )}
            {!confirming && !busy && !error && <p className="mt-2 text-xs text-muted">JPG, PNG or WebP, up to 5 MB</p>}
            {busy && <p role="status" className="mt-2 text-xs text-muted">{busy}</p>}
            {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
          </div>
        </dialog>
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
