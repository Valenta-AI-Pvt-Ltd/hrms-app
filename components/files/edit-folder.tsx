"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState } from "react"
import { Panel, fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { isFileHr, SECTIONS, UPLOADER_LABEL, UPLOADERS, VISIBILITY, VISIBILITY_LABEL, type FileScope, type FileUploader, type FileVisibility } from "@/lib/files"
import { deleteFolderAction, updateFolderAction } from "@/server/actions/files"

type Folder = { id: string; name: string; description: string | null; scope: FileScope; section: string; visibility: FileVisibility; uploader: FileUploader; badge: string | null; pinned: boolean; team: string | null }

/** Edit a folder's details, who can see it, who can upload, and whether it is pinned to Quick access. */
export function EditFolder({ orgSlug, folder, role, onClose, onSaved }: { orgSlug: string; folder: Folder; role: string; onClose: () => void; onSaved: () => void }) {
  const { pending, message, run } = useRun()
  const [f, setF] = useState({ name: folder.name, description: folder.description ?? "", section: folder.section, visibility: folder.visibility, uploader: folder.uploader, badge: folder.badge ?? "", pinned: folder.pinned, team: folder.team ?? "" })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }))
  const admin = folder.scope !== "MY" && isFileHr(role)

  const save = () => run(() => updateFolderAction(orgSlug, folder.id, { name: f.name, description: f.description, section: SECTIONS.includes(f.section as never) ? (f.section as (typeof SECTIONS)[number]) : undefined, visibility: f.visibility, uploader: f.uploader, badge: f.badge || null, pinned: f.pinned, team: f.team || null }), onSaved)
  const remove = () => { if (confirm("Delete this folder and all its files?")) run(() => deleteFolderAction(orgSlug, folder.id), onSaved) }

  return (
    <Panel title="Folder settings" side busy={pending} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        <label className="block text-[13px] font-semibold text-ink">Name<RequiredMark /><input value={f.name} onChange={set("name")} className={fieldCls} /></label>
        <label className="block text-[13px] font-semibold text-ink">Description<input value={f.description} onChange={set("description")} className={fieldCls} /></label>
        {folder.scope === "ORG" && <label className="block text-[13px] font-semibold text-ink">Group<select value={f.section} onChange={set("section")} className={fieldCls}>{SECTIONS.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>}
        {admin && (
          <>
            <label className="block text-[13px] font-semibold text-ink">Visible to<select value={f.visibility} onChange={set("visibility")} className={fieldCls}>{VISIBILITY.map((v) => <option key={v} value={v}>{VISIBILITY_LABEL[v]}</option>)}</select></label>
            {((folder.scope === "ORG" && f.visibility === "TEAM") || folder.scope === "TEAM") && <label className="block text-[13px] font-semibold text-ink">Which team<RequiredMark /><input value={f.team} onChange={set("team")} placeholder="e.g. Finance" className={fieldCls} /><span className="mt-1 block text-[11px] font-normal text-muted">Must match the department name exactly.</span></label>}
            <label className="block text-[13px] font-semibold text-ink">Who can upload<select value={f.uploader} onChange={set("uploader")} className={fieldCls}>{UPLOADERS.map((u) => <option key={u} value={u}>{UPLOADER_LABEL[u]}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-[13px] font-semibold text-ink">Badge<input value={f.badge} onChange={set("badge")} placeholder="e.g. Current" className={fieldCls} /></label>
              <label className="mt-7 flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={f.pinned} onChange={(e) => setF((p) => ({ ...p, pinned: e.target.checked }))} className="h-4 w-4 rounded border-gray-300" /> Pin to Quick access</label>
            </div>
          </>
        )}

        <RunMessage message={message} onlyErrors />
        <div className="flex gap-2.5 border-t border-line pt-4">
          <button type="button" disabled={pending} onClick={save} className={mainBtn}>{pending ? "Saving…" : "Save changes"}</button>
          <button type="button" onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
        <button type="button" disabled={pending} onClick={remove} className="text-sm font-semibold text-red-600 hover:underline">Delete this folder</button>
      </div>
    </Panel>
  )
}
