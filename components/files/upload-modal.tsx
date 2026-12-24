"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState } from "react"
import { Loader2, UploadCloud } from "lucide-react"
import { Panel, fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { DOCUMENT_ACCEPT } from "@/lib/document-types"

/** Upload one or more files into a folder the person can upload to. Posts to the files API route. */
export function UploadModal({ targets, folderId, canManage, onClose, onDone }: { targets: { id: string; name: string }[]; folderId?: string; canManage: boolean; onClose: () => void; onDone: () => void }) {
  const [target, setTarget] = useState(folderId ?? targets[0]?.id ?? "")
  const [files, setFiles] = useState<File[]>([])
  const [readRequired, setReadRequired] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [doneCount, setDoneCount] = useState(0)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!target || !files.length) { setError("Choose a folder and at least one file"); return }
    setBusy(true); setError(null); setDoneCount(0)
    const failed: string[] = []
    let ok = 0
    for (const file of files) {
      const body = new FormData()
      body.set("folderId", target); body.set("file", file); body.set("readRequired", readRequired ? "1" : "0")
      const res = await fetch("/api/files/upload", { method: "POST", body }).catch(() => null)
      const json = await res?.json().catch(() => ({ ok: false }))
      if (!res?.ok || !json?.ok) failed.push(file.name) // keep going; don't stop at the first failure
      else { ok += 1; setDoneCount((n) => n + 1) }
    }
    setBusy(false)
    if (failed.length) {
      // Keep the modal open with the error and leave only the failed files, ready to retry.
      setError(`${ok} uploaded. ${failed.length} could not be uploaded: ${failed.join(", ")}.`)
      setFiles((prev) => prev.filter((f) => failed.includes(f.name)))
    } else {
      onDone()
    }
  }

  return (
    <Panel title="Upload files" busy={busy} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {!folderId && (
          <label className="block text-[13px] font-semibold text-ink">Folder<RequiredMark />
            <select value={target} onChange={(e) => setTarget(e.target.value)} className={fieldCls}>{targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          </label>
        )}
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-page px-4 py-8 text-center hover:border-brand">
          <UploadCloud className="h-7 w-7 text-gray-400" aria-hidden />
          <span className="text-sm font-semibold text-ink">{files.length ? `${files.length} file${files.length === 1 ? "" : "s"} chosen` : <>Choose files<RequiredMark /></>}</span>
          <span className="text-xs text-muted">PDF, JPG, PNG or Word · up to 10 MB each</span>
          <input type="file" multiple accept={DOCUMENT_ACCEPT} className="sr-only" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
        </label>
        {canManage && <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={readRequired} onChange={(e) => setReadRequired(e.target.checked)} className="h-4 w-4 rounded border-gray-300" /> Require employees to read and acknowledge</label>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {busy && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Uploading {doneCount + 1} of {files.length}…</p>}
        <div className="flex gap-2.5">
          <button type="submit" disabled={busy} className={mainBtn}>{busy ? "Uploading…" : "Upload"}</button>
          <button type="button" disabled={busy} onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </form>
    </Panel>
  )
}
