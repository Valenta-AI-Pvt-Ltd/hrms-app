"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState } from "react"
import { Panel, fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { isFileHr, SECTIONS, TONES, UPLOADER_LABEL, UPLOADERS, VISIBILITY, VISIBILITY_LABEL, type FileScope, type FileUploader, type FileVisibility, type Section, type Tone } from "@/lib/files"
import { createFolderAction } from "@/server/actions/files"

/** Create a folder. For Organisation and Team folders HR also sets who can see it and who can upload. */
export function NewFolder({ orgSlug, scope, role, onClose, onSaved }: { orgSlug: string; scope: FileScope; role: string; onClose: () => void; onSaved: () => void }) {
  const { pending, message, run } = useRun()
  const [f, setF] = useState({ name: "", description: "", section: "Policies", visibility: "EVERYONE", uploader: "HR_ADMINS", tone: "slate", badge: "", team: "" })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }))
  const admin = scope !== "MY" && isFileHr(role)

  return (
    <Panel title="New folder" side busy={pending} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => createFolderAction(orgSlug, { name: f.name, description: f.description, scope, section: f.section as Section, visibility: f.visibility as FileVisibility, uploader: f.uploader as FileUploader, tone: f.tone as Tone, badge: f.badge, team: f.team }), onSaved) }} className="space-y-4">
        <p className="text-xs text-muted">Fields marked <span className="text-red-600">*</span> are required.</p>
        <label className="block text-[13px] font-semibold text-ink">Name<RequiredMark /><input required value={f.name} onChange={set("name")} className={fieldCls} /></label>
        <label className="block text-[13px] font-semibold text-ink">Description<input value={f.description} onChange={set("description")} placeholder="A short line about this folder" className={fieldCls} /></label>

        {scope === "ORG" && <label className="block text-[13px] font-semibold text-ink">Group<select value={f.section} onChange={set("section")} className={fieldCls}>{SECTIONS.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>}
        {scope === "TEAM" && <label className="block text-[13px] font-semibold text-ink">Team / department{isFileHr(role) && <RequiredMark />}<input value={f.team} onChange={set("team")} placeholder="e.g. Finance" className={fieldCls} /></label>}

        {admin && (
          <>
            <label className="block text-[13px] font-semibold text-ink">Visible to<select value={f.visibility} onChange={set("visibility")} className={fieldCls}>{VISIBILITY.map((v) => <option key={v} value={v}>{VISIBILITY_LABEL[v]}</option>)}</select></label>
            {scope === "ORG" && f.visibility === "TEAM" && <label className="block text-[13px] font-semibold text-ink">Which team<RequiredMark /><input value={f.team} onChange={set("team")} placeholder="e.g. Finance" className={fieldCls} /></label>}
            <label className="block text-[13px] font-semibold text-ink">Who can upload<select value={f.uploader} onChange={set("uploader")} className={fieldCls}>{UPLOADERS.map((u) => <option key={u} value={u}>{UPLOADER_LABEL[u]}</option>)}</select></label>
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-[13px] font-semibold text-ink">Colour<select value={f.tone} onChange={set("tone")} className={fieldCls}>{TONES.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</select></label>
          <label className="block text-[13px] font-semibold text-ink">Badge (optional)<input value={f.badge} onChange={set("badge")} placeholder="e.g. Current" className={fieldCls} /></label>
        </div>

        <RunMessage message={message} onlyErrors />
        <div className="flex gap-2.5 border-t border-line pt-4">
          <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Creating…" : "Create folder"}</button>
          <button type="button" onClick={onClose} className={plainBtn}>Cancel</button>
        </div>
      </form>
    </Panel>
  )
}
