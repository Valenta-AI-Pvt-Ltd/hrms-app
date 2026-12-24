"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Folder, FolderInput, Trash2, Upload } from "lucide-react"
import { UploadModal } from "@/components/files/upload-modal"
import { EditFolder } from "@/components/files/edit-folder"
import { Table } from "@/components/it-assets/parts"
import { fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { fmtSize, KIND_TONE, UPLOADER_LABEL, VISIBILITY_LABEL, type FileKind, type FileScope, type FileUploader, type FileVisibility } from "@/lib/files"
import { acknowledgeFileAction, deleteFileAction, moveFileAction, remindToReadAction } from "@/server/actions/files"
import { cn } from "@/lib/utils"

type FileRow = { id: string; name: string; description: string | null; kind: FileKind; size: number | null; uploadedBy: string; updatedOn: string; readRequired: boolean; acks: number; percent: number | null; mineAcked: boolean; canDelete: boolean }
type Target = { id: string; name: string }
type Data = {
  id: string; name: string; description: string | null; scope: FileScope; section: string
  visibility: FileVisibility; uploader: FileUploader; team: string | null; badge: string | null; pinned: boolean
  canManage: boolean; canUpload: boolean; files: FileRow[]; fileCount: number; eligibleCount: number; myPending: { id: string; name: string }[]; moveTargets: Target[]
}

export function FolderDetail({ orgSlug, data, role }: { orgSlug: string; data: Data; role: string }) {
  const router = useRouter()
  const { pending, message, run } = useRun()
  const [uploading, setUploading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState<FileRow | null>(null)
  const [moving, setMoving] = useState<FileRow | null>(null)

  const managedBy = data.scope === "ORG" ? "HR team" : data.scope === "TEAM" ? data.team ?? "Team leads" : "You"

  const acknowledgeAll = () => run(async () => {
    for (const p of data.myPending) { const r = await acknowledgeFileAction(orgSlug, p.id); if (!r.ok) return r }
    return { ok: true, message: "Thanks — marked as read" }
  }, () => router.refresh())

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="mb-1 text-[13px] text-muted">Files › {data.scope === "ORG" ? "Organisation" : data.scope === "TEAM" ? "Team" : "My files"}</p>
          <h1 className="text-xl font-semibold text-ink sm:text-2xl">{data.name}</h1>
          <p className="mt-1 text-[13px] text-muted">{data.description ?? `${data.fileCount} ${data.fileCount === 1 ? "file" : "files"}`}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/${orgSlug}/documents?scope=${data.scope}`} className={plainBtn}><ArrowLeft className="h-4 w-4" aria-hidden /> All folders</Link>
          {data.canUpload && <button type="button" onClick={() => setUploading(true)} className={mainBtn}><Upload className="h-4 w-4" aria-hidden /> Upload files</button>}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <div>
          <RunMessage message={message} />
          <Table label="Files" heads={["Name", "Uploaded by", "Updated", "Size", "Read by", ""]} width="min-w-[52rem]" empty={data.files.length ? null : "No files in this folder yet."}>
            {data.files.map((f) => (
              <tr key={f.id} className="align-middle">
                <td>
                  <div className="flex items-center gap-3">
                    <span className={cn("flex h-7 w-10 flex-shrink-0 items-center justify-center rounded text-[10px] font-bold text-white", KIND_TONE[f.kind])}>{f.kind}</span>
                    <span className="min-w-0"><span className="block font-semibold text-ink">{f.name}</span>{f.description && <span className="block truncate text-xs text-muted">{f.description}</span>}</span>
                  </div>
                </td>
                <td className="text-muted">{f.uploadedBy}</td>
                <td className="text-muted">{f.updatedOn}</td>
                <td className="tabular-nums text-muted">{fmtSize(f.size)}</td>
                <td className="w-40">
                  {f.readRequired ? (
                    <div>
                      <span className="flex items-baseline gap-1.5"><span className="text-sm font-semibold tabular-nums text-ink">{f.percent}%</span><span className="text-xs text-muted">acknowledged</span></span>
                      <span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-gray-200"><span className={cn("block h-full rounded-full", (f.percent ?? 0) >= 80 ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${f.percent}%` }} /></span>
                    </div>
                  ) : <span className="text-xs text-muted">Not required</span>}
                </td>
                <td className="whitespace-nowrap text-right">
                  <a href={`/api/files/${f.id}`} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">View</a>
                  <a href={`/api/files/${f.id}?download=1`} className="ml-3 font-semibold text-brand hover:underline">Download</a>
                  {f.canDelete && data.moveTargets.length > 0 && <button type="button" disabled={pending} onClick={() => setMoving(f)} className="ml-3 align-middle text-muted hover:text-ink disabled:opacity-60" aria-label={`Move ${f.name}`}><FolderInput className="inline h-4 w-4" aria-hidden /></button>}
                  {f.canDelete && <button type="button" disabled={pending} onClick={() => setDeleting(f)} className="ml-3 align-middle text-muted hover:text-red-600 disabled:opacity-60" aria-label={`Delete ${f.name}`}><Trash2 className="inline h-4 w-4" aria-hidden /></button>}
                </td>
              </tr>
            ))}
          </Table>
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-white p-5">
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-page"><Folder className="h-5 w-5 text-ink" aria-hidden /></span>
            <h2 className="text-base font-semibold text-ink">{data.name}</h2>
            <p className="text-xs text-muted">{data.fileCount} files · {data.scope === "ORG" ? "Organisation" : data.scope === "TEAM" ? "Team" : "Private"}</p>
            <dl className="mt-4 space-y-2 text-sm">
              <Row label="Visible to" value={VISIBILITY_LABEL[data.visibility]} />
              <Row label="Managed by" value={managedBy} />
              <Row label="Can upload" value={UPLOADER_LABEL[data.uploader]} />
              <Row label="Read receipt" value={data.files.some((f) => f.readRequired) ? "Required for some files" : "Not required"} />
            </dl>
          </div>

          {data.myPending.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm text-amber-900">You haven&apos;t acknowledged <strong>{data.myPending.length === 1 ? data.myPending[0].name : `${data.myPending.length} documents`}</strong>.</p>
              <button type="button" disabled={pending} onClick={acknowledgeAll} className={cn(mainBtn, "mt-3 w-full bg-amber-600 hover:bg-amber-700")}>{pending ? "Saving…" : "Read and acknowledge"}</button>
            </div>
          )}

          {data.canManage && (
            <div className="rounded-2xl border border-line bg-white p-5">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Admin options</h3>
              <div className="flex flex-col items-start gap-2.5 text-sm font-semibold text-brand">
                <button type="button" onClick={() => setEditing(true)} className="hover:underline">Change who can see this folder</button>
                <button type="button" disabled={pending} onClick={() => run(() => remindToReadAction(orgSlug, data.id), () => router.refresh())} className="hover:underline disabled:opacity-60">Send a reminder to read</button>
                <a href={`/api/export/file-acks?orgSlug=${orgSlug}&folderId=${data.id}`} className="hover:underline">Download acknowledgement report</a>
              </div>
            </div>
          )}
        </aside>
      </div>

      {uploading && <UploadModal targets={[{ id: data.id, name: data.name }]} folderId={data.id} canManage={data.canManage} onClose={() => setUploading(false)} onDone={() => { setUploading(false); router.refresh() }} />}
      {editing && <EditFolder orgSlug={orgSlug} folder={data} role={role} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); router.refresh() }} />}
      {deleting && <DeleteFileModal orgSlug={orgSlug} file={deleting} onClose={() => setDeleting(null)} onDone={() => { setDeleting(null); router.refresh() }} />}
      {moving && <MoveFileModal orgSlug={orgSlug} file={moving} targets={data.moveTargets} onClose={() => setMoving(null)} onDone={() => { setMoving(null); router.refresh() }} />}
    </div>
  )
}

function DeleteFileModal({ orgSlug, file, onClose, onDone }: { orgSlug: string; file: FileRow; onClose: () => void; onDone: () => void }) {
  const { pending, message, run } = useRun()
  return (
    <Panel title="Delete file" busy={pending} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">Remove <span className="font-semibold text-ink">{file.name}</span>? This cannot be undone.</p>
        <RunMessage message={message} onlyErrors />
        <div className="flex gap-2.5">
          <button type="button" disabled={pending} onClick={() => run(() => deleteFileAction(orgSlug, file.id), onDone)} className="inline-flex h-10 items-center rounded-full bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">{pending ? "Removing…" : "Delete file"}</button>
          <button type="button" onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </div>
    </Panel>
  )
}

function MoveFileModal({ orgSlug, file, targets, onClose, onDone }: { orgSlug: string; file: FileRow; targets: Target[]; onClose: () => void; onDone: () => void }) {
  const { pending, message, run } = useRun()
  const [to, setTo] = useState(targets[0]?.id ?? "")
  return (
    <Panel title="Move file" busy={pending} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (to) run(() => moveFileAction(orgSlug, file.id, to), onDone) }} className="space-y-4">
        <p className="text-sm text-muted">Move <span className="font-semibold text-ink">{file.name}</span> to another folder.</p>
        <label className="block text-[13px] font-semibold text-ink">Folder<RequiredMark /><select value={to} onChange={(e) => setTo(e.target.value)} className={fieldCls}>{targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <RunMessage message={message} onlyErrors />
        <div className="flex gap-2.5">
          <button type="submit" disabled={pending || !to} className={mainBtn}>{pending ? "Moving…" : "Move file"}</button>
          <button type="button" onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </form>
    </Panel>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="text-right font-semibold text-ink">{value}</dd></div>
}
