"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { FileText, Folder, Plus, Search, Upload } from "lucide-react"
import { NewFolder } from "@/components/files/new-folder"
import { UploadModal } from "@/components/files/upload-modal"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { FILE_SCOPES, SCOPE_LABEL, toneClass, type FileScope, type Tone } from "@/lib/files"
import { cn } from "@/lib/utils"

type Card = { id: string; name: string; description: string | null; section: string; tone: string | null; badge: string | null; pinned: boolean; fileCount: number; readRequired: boolean; canManage: boolean; fileNames: string[] }
type Data = { quickAccess: Card[]; sections: { section: string; folders: Card[] }[]; canManage: boolean; uploadTargets: { id: string; name: string }[] }

export function Library({ orgSlug, scope, data, role }: { orgSlug: string; scope: FileScope; data: Data; role: string }) {
  const router = useRouter()
  const [q, setQ] = useState("")
  const [sort, setSort] = useState<"az" | "za">("az")
  const [newFolder, setNewFolder] = useState(false)
  const [uploading, setUploading] = useState(false)

  const sections = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.sections
      .map((g) => ({ ...g, folders: g.folders.filter((f) => !needle || f.name.toLowerCase().includes(needle) || (f.description ?? "").toLowerCase().includes(needle) || f.fileNames.some((n) => n.toLowerCase().includes(needle))).sort((a, b) => (sort === "az" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name))) }))
      .filter((g) => g.folders.length)
  }, [data.sections, q, sort])

  const empty = sections.length === 0

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-[13px] text-muted">Files</p>
          <h1 className="text-2xl font-semibold leading-tight text-ink sm:text-3xl">{SCOPE_LABEL[scope].title}</h1>
          <p className="mt-1 text-[13px] text-muted">{SCOPE_LABEL[scope].about}</p>
        </div>
        <nav aria-label="File scope" className="self-start rounded-full border border-line bg-white p-1">
          <ul className="flex">
            {FILE_SCOPES.map((s) => (
              <li key={s}><Link href={`/${orgSlug}/documents?scope=${s}`} aria-current={s === scope ? "page" : undefined} className={cn("block rounded-full px-4 py-2 text-sm font-semibold", s === scope ? "bg-ink text-white" : "text-muted hover:text-ink")}>{SCOPE_LABEL[s].tab}</Link></li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 gap-3">
          <div className="relative max-w-xl flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all files and folders" aria-label="Search files" className="h-10 w-full rounded-lg border border-gray-300 bg-white pl-9 pr-3 text-sm text-ink placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand/20" />
          </div>
          <label className="sr-only" htmlFor="sort">Sort</label>
          <select id="sort" value={sort} onChange={(e) => setSort(e.target.value as "az" | "za")} className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink">
            <option value="az">Sort: Name A–Z</option>
            <option value="za">Sort: Name Z–A</option>
          </select>
        </div>
        {(data.canManage || data.uploadTargets.length > 0) && (
          <div className="flex items-center gap-2">
            {data.canManage && <button type="button" onClick={() => setNewFolder(true)} className={plainBtn}><Plus className="h-4 w-4" aria-hidden /> New folder</button>}
            {data.uploadTargets.length > 0 && <button type="button" onClick={() => setUploading(true)} className={mainBtn}><Upload className="h-4 w-4" aria-hidden /> Upload files</button>}
          </div>
        )}
      </div>

      {scope === "ORG" && data.quickAccess.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-ink">Quick access <span className="font-normal text-muted">Pinned by HR</span></h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.quickAccess.map((f) => <QuickCard key={f.id} orgSlug={orgSlug} folder={f} />)}
          </div>
        </section>
      )}

      {empty ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-16 text-center">
          <Folder className="mx-auto mb-3 h-8 w-8 text-gray-300" aria-hidden />
          <p className="text-[15px] font-semibold text-ink">No folders yet</p>
          <p className="mt-1 text-sm text-muted">{data.canManage ? "Create a folder to get started." : "Nothing has been shared here yet."}</p>
        </div>
      ) : (
        sections.map((g) => (
          <section key={g.section}>
            <h2 className="mb-2 text-sm font-semibold text-ink">{g.section}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {g.folders.map((f) => <FolderCard key={f.id} orgSlug={orgSlug} folder={f} />)}
            </div>
          </section>
        ))
      )}

      {newFolder && <NewFolder orgSlug={orgSlug} scope={scope} role={role} onClose={() => setNewFolder(false)} onSaved={() => { setNewFolder(false); router.refresh() }} />}
      {uploading && <UploadModal targets={data.uploadTargets} canManage={data.canManage} onClose={() => setUploading(false)} onDone={() => { setUploading(false); router.refresh() }} />}
    </div>
  )
}

function QuickCard({ orgSlug, folder }: { orgSlug: string; folder: Card }) {
  const tone = (folder.tone ?? "slate") as Tone
  const bg: Record<Tone, string> = { slate: "bg-slate-900", teal: "bg-teal-700", violet: "bg-violet-700", amber: "bg-amber-600", grey: "bg-gray-700" }
  return (
    <Link href={`/${orgSlug}/documents/${folder.id}`} className={cn("flex items-center gap-3 rounded-2xl p-5 text-white", bg[tone])}>
      <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-white/15"><FileText className="h-5 w-5" aria-hidden /></span>
      <span className="min-w-0"><span className="block font-semibold">{folder.name}</span><span className="block truncate text-sm text-white/70">{folder.description ?? `${folder.fileCount} files`}</span></span>
    </Link>
  )
}

function FolderCard({ orgSlug, folder }: { orgSlug: string; folder: Card }) {
  const tone = (folder.tone ?? "grey") as Tone
  return (
    <Link href={`/${orgSlug}/documents/${folder.id}`} className="group flex items-start gap-3 rounded-2xl border border-line bg-white p-4 hover:border-brand hover:shadow-sm">
      <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg", toneClass[tone])}><Folder className="h-4 w-4" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="block truncate font-semibold text-ink group-hover:text-brand">{folder.name}</span>
          {folder.readRequired && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Read required</span>}
          {folder.badge && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{folder.badge}</span>}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">{folder.description ?? `${folder.fileCount} ${folder.fileCount === 1 ? "file" : "files"}`}</span>
      </span>
    </Link>
  )
}
