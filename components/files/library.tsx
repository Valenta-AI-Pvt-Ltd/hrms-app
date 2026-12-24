"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight, ArrowUpDown, BookOpenCheck, Building2, ChevronRight, FileText, Folder, FolderOpen, FolderPlus, Lock, Pin, Search, Upload, UserRound, Users } from "lucide-react"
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

  const total = sections.reduce((n, g) => n + g.folders.length, 0)
  const allFolders = data.sections.flatMap((g) => g.folders)
  const fileTotal = allFolders.reduce((n, f) => n + f.fileCount, 0)
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-ink text-white" aria-hidden><FolderOpen className="h-6 w-6" /></span>
          <div className="min-w-0">
            <p className="text-[13px] text-muted">Files</p>
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold leading-tight text-ink sm:text-2xl">
              {SCOPE_LABEL[scope].title}
              {scope === "MY" && <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700"><Lock className="h-3 w-3" aria-hidden /> Only you</span>}
              {scope === "TEAM" && <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700"><Users className="h-3 w-3" aria-hidden /> Your team</span>}
            </h1>
            <p className="mt-0.5 text-[13px] text-muted">{SCOPE_LABEL[scope].about}</p>
          </div>
        </div>
        <nav aria-label="File scope" className="relative max-w-full self-start overflow-x-auto rounded-2xl border border-line bg-white p-1 [scrollbar-width:none] lg:self-center">
          <ul className="flex">
            {FILE_SCOPES.map((s) => {
              const Icon = SCOPE_ICON[s]
              return (
                <li key={s}>
                  <Link href={`/${orgSlug}/documents?scope=${s}`} aria-current={s === scope ? "page" : undefined} className={cn("flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-semibold transition", s === scope ? "bg-ink text-white" : "text-muted hover:bg-page hover:text-ink")}>
                    <Icon className="h-4 w-4" aria-hidden />{SCOPE_LABEL[s].tab}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-white p-2.5 sm:p-3">
        <label className="relative w-full sm:w-80 lg:w-96">
          <span className="sr-only">Search files</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all files and folders" className="h-10 w-full rounded-xl border border-line bg-page/60 pl-9 pr-3 text-sm text-ink placeholder:text-gray-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20" />
        </label>
        <label className="relative flex items-center">
          <span className="sr-only">Sort</span>
          <ArrowUpDown className="pointer-events-none absolute left-3 h-4 w-4 text-muted" aria-hidden />
          <select value={sort} onChange={(e) => setSort(e.target.value as "az" | "za")} className="h-10 rounded-xl border border-line bg-page/60 pl-9 pr-3 text-sm font-medium text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20">
            <option value="az">Name A–Z</option>
            <option value="za">Name Z–A</option>
          </select>
        </label>
        <p className="flex items-center gap-1.5 text-[13px] text-muted sm:ml-auto">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-1"><Folder className="h-3.5 w-3.5" aria-hidden /><b className="font-semibold text-ink">{allFolders.length}</b> {allFolders.length === 1 ? "folder" : "folders"}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-page px-2.5 py-1"><FileText className="h-3.5 w-3.5" aria-hidden /><b className="font-semibold text-ink">{fileTotal}</b> {fileTotal === 1 ? "file" : "files"}</span>
        </p>
        {(data.canManage || data.uploadTargets.length > 0) && (
          <div className="flex w-full items-center gap-2.5 sm:w-auto">
            {data.canManage && <button type="button" onClick={() => setNewFolder(true)} className={cn(plainBtn, "flex-1 border-line sm:flex-none")}><FolderPlus className="h-4 w-4" aria-hidden /> New folder</button>}
            {data.uploadTargets.length > 0 && <button type="button" onClick={() => setUploading(true)} className={cn(mainBtn, "flex-1 gap-2 sm:flex-none")}><Upload className="h-4 w-4" aria-hidden /> Upload files</button>}
          </div>
        )}
      </div>

      {scope === "ORG" && data.quickAccess.length > 0 && !q.trim() && (
        <section aria-labelledby="quick-access">
          <h2 id="quick-access" className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-ink">
            <Pin className="h-4 w-4 text-brand" aria-hidden /> Quick access <span className="font-normal text-muted">· pinned by HR</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.quickAccess.map((f) => <QuickCard key={f.id} orgSlug={orgSlug} folder={f} />)}
          </div>
        </section>
      )}

      {empty ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand" aria-hidden><Folder className="h-5 w-5" /></span>
          <p className="mt-3 text-[15px] font-semibold text-ink">{q.trim() ? "Nothing matches your search" : "No folders yet"}</p>
          <p className="mt-1 text-sm text-muted">{q.trim() ? "Try another word." : data.canManage ? "Create a folder to get started." : "Nothing has been shared here yet."}</p>
        </div>
      ) : (
        <>
          {q.trim() && <p className="text-[13px] text-muted" aria-live="polite"><b className="font-semibold text-ink">{total}</b> {total === 1 ? "folder matches" : "folders match"}</p>}
          {sections.map((g, gi) => (
            <section key={g.section} aria-label={g.section}>
              <h2 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-ink">
                {g.section}
                <span className="rounded-full bg-white px-2 text-xs font-semibold leading-5 text-muted ring-1 ring-line">{g.folders.length}</span>
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4">
                {g.folders.map((f) => <FolderCard key={f.id} orgSlug={orgSlug} folder={f} />)}
                {data.canManage && !q.trim() && gi === sections.length - 1 && (
                  <button type="button" onClick={() => setNewFolder(true)} className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-white/50 p-4 text-sm font-semibold text-muted transition hover:border-brand-light hover:bg-white hover:text-brand">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-page" aria-hidden><FolderPlus className="h-5 w-5" /></span>
                    New folder
                  </button>
                )}
              </div>
            </section>
          ))}
        </>
      )}

      {newFolder && <NewFolder orgSlug={orgSlug} scope={scope} role={role} onClose={() => setNewFolder(false)} onSaved={() => { setNewFolder(false); router.refresh() }} />}
      {uploading && <UploadModal targets={data.uploadTargets} canManage={data.canManage} onClose={() => setUploading(false)} onDone={() => { setUploading(false); router.refresh() }} />}
    </div>
  )
}

const SCOPE_ICON: Record<FileScope, React.ComponentType<{ className?: string }>> = { MY: UserRound, TEAM: Users, ORG: Building2 }
// Without a description, the first file names say what is inside
const preview = (f: Card) => (f.fileNames.length ? f.fileNames.slice(0, 2).join(", ") + (f.fileNames.length > 2 ? ` +${f.fileNames.length - 2} more` : "") : "Empty folder")
const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`

function QuickCard({ orgSlug, folder }: { orgSlug: string; folder: Card }) {
  const tone = (folder.tone ?? "slate") as Tone
  const bg: Record<Tone, string> = {
    slate: "from-ink to-[#1d3f55]",
    teal: "from-teal-800 to-teal-600",
    violet: "from-violet-800 to-violet-600",
    amber: "from-amber-700 to-amber-500",
    grey: "from-gray-800 to-gray-600",
  }
  return (
    <Link href={`/${orgSlug}/documents/${folder.id}`} className={cn("group relative flex items-start gap-3.5 overflow-hidden rounded-2xl bg-gradient-to-br p-4 text-white transition hover:-translate-y-0.5 hover:shadow-lg sm:p-5", bg[tone])}>
      <span aria-hidden className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10" />
      <span className="relative flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20"><FileText className="h-5 w-5" aria-hidden /></span>
      <span className="relative min-w-0 flex-1">
        <span className="block font-semibold">{folder.name}</span>
        <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-white/75">{folder.description ?? files(folder.fileCount)}</span>
        <span className="mt-3 flex items-center justify-between gap-2 text-xs">
          <span className="rounded-full bg-white/15 px-2 py-0.5 font-semibold">{files(folder.fileCount)}</span>
          <span className="inline-flex items-center gap-1 font-semibold">Open <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden /></span>
        </span>
      </span>
    </Link>
  )
}

function FolderCard({ orgSlug, folder }: { orgSlug: string; folder: Card }) {
  const tone = (folder.tone ?? "grey") as Tone
  return (
    <Link href={`/${orgSlug}/documents/${folder.id}`} className="group flex h-full flex-col rounded-2xl border border-line bg-white p-4 transition hover:-translate-y-0.5 hover:border-brand-light hover:shadow-md">
      <span className="mb-3.5 flex items-start gap-3">
        <span className={cn("flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl", toneClass[tone])}><Folder className="h-5 w-5" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold leading-snug text-ink group-hover:text-brand">{folder.name}</span>
          <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted">{folder.description ?? preview(folder)}</span>
        </span>
      </span>
      <span className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-line pt-3 text-[11px] font-semibold">
        <span className="inline-flex items-center gap-1 rounded-full bg-page px-2 py-0.5 text-muted"><FileText className="h-3 w-3" aria-hidden />{files(folder.fileCount)}</span>
        {folder.readRequired && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800"><BookOpenCheck className="h-3 w-3" aria-hidden />Read required</span>}
        {folder.badge && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">{folder.badge}</span>}
        <ChevronRight className="ml-auto h-4 w-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
      </span>
    </Link>
  )
}
