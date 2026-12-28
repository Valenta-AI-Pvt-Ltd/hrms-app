"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Check, ClipboardCheck, Download, FileImage, FilePlus2, FileText, IdCard, Landmark, Printer, Trash2, Upload, Wallet, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { removeDocument } from "@/server/actions/documents"
import {
  DOCUMENT_ACCEPT, DOCUMENT_GROUPS, DOCUMENT_TYPES, fileSize, MAX_DOCUMENT_BYTES, opensInBrowser, TOO_LARGE, type DocumentType,
} from "@/lib/document-types"
import type { DocumentRow } from "@/server/documents"

const FAILED = "Could not reach the server. Check your connection and try again."

type Props = { orgSlug: string; employeeId: string; rows: DocumentRow[]; canUpload: boolean; canDelete: boolean }

const GROUP_ICON: Record<string, LucideIcon> = {
  Payslips: Wallet,
  "On-boarding documents": ClipboardCheck,
  "Employee documents": IdCard,
  "Statutory documents": Landmark,
}

/** All documents of a person, by group. Types without a file are listed too, to show what is missing. */
export function Documents(props: Props) {
  const has = (key: string) => props.rows.some((r) => r.type === key)
  const added = DOCUMENT_TYPES.filter((t) => has(t.key)).length
  const pct = Math.round((added / DOCUMENT_TYPES.length) * 100)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-brand-light/40 bg-white p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold text-ink">
              {added} of {DOCUMENT_TYPES.length} documents added
            </p>
            <span className="text-sm font-semibold tabular-nums text-brand">{pct}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-page">
            <div className="h-full origin-left rounded-full bg-gradient-to-r from-ink to-brand motion-safe:animate-grow-x" style={{ width: `${Math.max(2, pct)}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted">{props.rows.length} {props.rows.length === 1 ? "file" : "files"} in total · {DOCUMENT_TYPES.length - added} still missing</p>
        </div>
      </div>
      {!props.canUpload && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Uploading is off: document storage is not set up on this server. Ask your administrator.</p>}
      {DOCUMENT_GROUPS.map((g, gi) => {
        const types = DOCUMENT_TYPES.filter((t) => t.group === g)
        const done = types.filter((t) => has(t.key)).length
        const Icon = GROUP_ICON[g] ?? FileText
        return (
          <section key={g} aria-label={g} className="rounded-2xl border border-brand-light/40 bg-white p-4 motion-safe:animate-rise sm:p-5" style={{ animationDelay: `${gi * 60}ms` }}>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand" aria-hidden>
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-semibold text-ink">{g}</h3>
                <p className="text-xs text-muted">{types.length === 1 ? (done ? "Added" : "Not added yet") : `${done} of ${types.length} added`}</p>
              </div>
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", done === types.length ? "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200" : "bg-page text-muted")}>
                {done === types.length && <Check className="h-3.5 w-3.5" aria-hidden />}
                {done === types.length ? "Complete" : `${types.length - done} missing`}
              </span>
            </div>
            <ul className={cn("mt-4 grid gap-3", types.length > 1 && "md:grid-cols-2 2xl:grid-cols-3")}>
              {types.map((t) => (
                <DocumentTypeRow key={t.key} card type={t} {...props} rows={props.rows.filter((r) => r.type === t.key)} />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

type RowProps = Props & { type: DocumentType; formId?: string; compact?: boolean; card?: boolean }

/** One type of document with its files. formId: the related form they belong to. compact: for a table, whose column has the name. */
export function DocumentTypeRow({ type, formId, compact, card, orgSlug, employeeId, rows, canUpload, canDelete }: RowProps) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [refreshing, refresh] = useTransition()
  const [error, setError] = useState("")

  async function upload(file: File | undefined) {
    if (!file) return
    setError("")
    if (file.size > MAX_DOCUMENT_BYTES) return setError(TOO_LARGE)
    setBusy(true)
    const form = new FormData()
    form.set("employeeId", employeeId)
    form.set("type", type.key)
    if (formId) form.set("formId", formId)
    form.set("file", file)
    try {
      const res = await fetch("/api/documents", { method: "POST", body: form })
      const body = (await res.json()) as { ok: boolean; message?: string }
      if (body.ok) refresh(() => router.refresh())
      else setError(body.message ?? FAILED)
    } catch {
      setError(FAILED)
    }
    setBusy(false)
  }

  const working = busy || refreshing
  const filled = rows.length > 0
  return (
    <li className={cn(compact ? undefined : card ? "flex flex-col justify-center rounded-xl border p-3 transition-colors" : "py-3", card && (filled ? "col-span-full border-line bg-white" : "border-dashed border-brand-light/70 bg-page/40 hover:border-brand-light"))}>
      <div className="flex items-center justify-between gap-3">
        {card && (
          <span className={cn("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg", filled ? "bg-emerald-50 text-emerald-700" : "bg-white text-muted ring-1 ring-inset ring-line")} aria-hidden>
            {filled ? <Check className="h-4 w-4" /> : <FilePlus2 className="h-4 w-4" />}
          </span>
        )}
        <div className="min-w-0 flex-1">
          {!compact && <p className={cn("text-sm", card ? "font-medium text-ink" : "text-ink")}>{type.label}</p>}
          {card ? (
            <p className={cn("text-xs", filled ? "text-emerald-700" : "text-muted")}>{filled ? `${rows.length} ${rows.length === 1 ? "file" : "files"} added` : "Not added yet"}</p>
          ) : (
            rows.length === 0 && <p className="text-xs text-gray-400">Not added</p>
          )}
        </div>
        {canUpload && (
          <>
            <input
              ref={inputRef}
              type="file"
              hidden
              accept={DOCUMENT_ACCEPT}
              aria-label={`File for ${type.label}`}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = "" // so the same file can be chosen again
                void upload(file)
              }}
            />
            <button
              type="button"
              disabled={working}
              onClick={() => inputRef.current?.click()}
              aria-label={`Upload ${type.label}`}
              className={cn(
                "inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors disabled:opacity-60",
                filled ? "bg-brand-tint text-brand ring-1 ring-inset ring-brand-light/60 hover:bg-brand-light/40" : "bg-brand text-white shadow-sm shadow-brand/25 hover:bg-brand-dark",
              )}
            >
              <Upload className="h-4 w-4" aria-hidden /> {working ? "Uploading…" : filled ? "Add" : "Upload"}
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <ul className={cn("mt-2 space-y-1.5", card && "mt-3 grid gap-2 space-y-0 border-t border-line pt-3 md:grid-cols-2 2xl:grid-cols-3")}>
          {rows.map((r) => (
            <FileRow key={r.id} row={r} orgSlug={orgSlug} canDelete={canDelete} />
          ))}
        </ul>
      )}
    </li>
  )
}

function FileRow({ row: r, orgSlug, canDelete }: { row: DocumentRow; orgSlug: string; canDelete: boolean }) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const link = `/api/documents/${r.id}`

  // In a tab of its own: the security headers do not allow files inside the page
  function print() {
    setError("")
    const tab = window.open(link, "_blank")
    if (!tab) return setError("The browser blocked the new tab. Allow pop-ups for this site, or open the file and print it there.")
    tab.addEventListener("load", () => {
      try {
        tab.print()
      } catch {
        // Some browsers do not let a page print a PDF: the file is open, so it can be printed there
      }
    })
  }

  const remove = () =>
    start(async () => {
      setError("")
      const res = await removeDocument(orgSlug, r.id).catch(() => ({ ok: false, message: FAILED }))
      if (!res.ok) setError(res.message ?? FAILED)
    })

  return (
    <li className="group rounded-xl bg-page/80 px-2.5 py-2 transition-colors hover:bg-brand-tint/50">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-white text-brand ring-1 ring-inset ring-line" aria-hidden>
          {r.contentType?.startsWith("image/") ? <FileImage className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          {/* Plain links: these are files, not pages of the app */}
          <a href={link} target={opensInBrowser(r.contentType) ? "_blank" : undefined} rel="noopener" className="block truncate text-sm font-semibold text-ink hover:text-brand hover:underline">
            {r.name}
          </a>
          <p className="text-xs text-muted">
            {fileSize(r.size)} · {r.addedOn} · {r.addedBy}
          </p>
        </div>
        {opensInBrowser(r.contentType) && (
          <button type="button" onClick={print} aria-label={`Print ${r.name}`} title="Print" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white hover:text-brand">
            <Printer className="h-4 w-4" aria-hidden />
          </button>
        )}
        <a href={`${link}?download=1`} aria-label={`Download ${r.name}`} title="Download" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white hover:text-brand">
          <Download className="h-4 w-4" aria-hidden />
        </a>
        {canDelete && !confirming && (
          <button type="button" onClick={() => setConfirming(true)} aria-label={`Delete ${r.name}`} title="Delete" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700">
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      {confirming && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <p className="flex-1">Delete this file? It cannot be brought back.</p>
          <button type="button" autoFocus disabled={pending} onClick={() => setConfirming(false)} className="h-9 rounded-lg border border-gray-300 bg-white px-3 font-semibold disabled:opacity-60">
            Keep
          </button>
          <button type="button" disabled={pending} onClick={remove} className="h-9 rounded-lg bg-red-600 px-3 font-semibold text-white hover:bg-red-700 disabled:opacity-60">
            {pending ? "Deleting…" : "Delete"}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
    </li>
  )
}
