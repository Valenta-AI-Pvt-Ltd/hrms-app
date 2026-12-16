"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Download, FileText, Printer, Trash2, Upload } from "lucide-react"
import { removeDocument } from "@/server/actions/documents"
import {
  DOCUMENT_ACCEPT, DOCUMENT_GROUPS, DOCUMENT_TYPES, fileSize, MAX_DOCUMENT_BYTES, opensInBrowser, TOO_LARGE, type DocumentType,
} from "@/lib/document-types"
import type { DocumentRow } from "@/server/documents"

const FAILED = "Could not reach the server. Check your connection and try again."

type Props = { orgSlug: string; employeeId: string; rows: DocumentRow[]; canUpload: boolean; canDelete: boolean }

/** All documents of a person, by group. Types without a file are listed too, to show what is missing. */
export function Documents(props: Props) {
  return (
    <div className="space-y-6">
      {!props.canUpload && <p className="text-sm text-muted">Uploading is off: document storage is not set up on this server. Ask your administrator.</p>}
      {DOCUMENT_GROUPS.map((g) => (
        <section key={g} aria-label={g}>
          <h3 className="text-sm font-semibold text-ink">{g}</h3>
          <ul className="mt-1 divide-y divide-line">
            {DOCUMENT_TYPES.filter((t) => t.group === g).map((t) => (
              <DocumentTypeRow key={t.key} type={t} {...props} rows={props.rows.filter((r) => r.type === t.key)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

type RowProps = Props & { type: DocumentType; formId?: string; compact?: boolean }

/** One type of document with its files. formId: the related form they belong to. compact: for a table, whose column has the name. */
export function DocumentTypeRow({ type, formId, compact, orgSlug, employeeId, rows, canUpload, canDelete }: RowProps) {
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
  return (
    <li className={compact ? undefined : "py-3"}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          {!compact && <p className="text-sm text-ink">{type.label}</p>}
          {rows.length === 0 && <p className="text-xs text-gray-400">Not added</p>}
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
              className="inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"
            >
              <Upload className="h-4 w-4" aria-hidden /> {working ? "Uploading…" : "Upload"}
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
        <ul className="mt-2 space-y-1.5">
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
    <li className="rounded-lg bg-page px-3 py-2">
      <div className="flex items-center gap-2">
        <FileText className="h-4 w-4 flex-shrink-0 text-muted" aria-hidden />
        <div className="min-w-0 flex-1">
          {/* Plain links: these are files, not pages of the app */}
          <a href={link} target={opensInBrowser(r.contentType) ? "_blank" : undefined} rel="noopener" className="block truncate text-sm font-medium text-brand hover:underline">
            {r.name}
          </a>
          <p className="text-xs text-muted">
            {fileSize(r.size)} · {r.addedOn} · {r.addedBy}
          </p>
        </div>
        {opensInBrowser(r.contentType) && (
          <button type="button" onClick={print} aria-label={`Print ${r.name}`} title="Print" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-white">
            <Printer className="h-4 w-4" aria-hidden />
          </button>
        )}
        <a href={`${link}?download=1`} aria-label={`Download ${r.name}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-white">
          <Download className="h-4 w-4" aria-hidden />
        </a>
        {canDelete && !confirming && (
          <button type="button" onClick={() => setConfirming(true)} aria-label={`Delete ${r.name}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-red-700 hover:bg-red-50">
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
