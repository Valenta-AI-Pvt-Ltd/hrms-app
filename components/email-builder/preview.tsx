"use client"

import { useEffect, useState } from "react"
import { AlertTriangle, CircleAlert, CircleCheck, Loader2, Maximize2, Minimize2, Monitor, Smartphone, X } from "lucide-react"
import type { Problem } from "@/lib/email-builder/check"
import { cn } from "@/lib/utils"
import type { Outcome } from "@/server/actions/email-templates"
import type { Preview } from "@/server/email-templates"
import { tool } from "./ui"

/** The real email, made by the server the same way as when it is sent, with example values. */
export function PreviewWindow({ title, load, onProblem, onClose, children }: { title: string; load: () => Promise<Outcome<Preview>>; onProblem?: (id: string) => void; onClose: () => void; children?: React.ReactNode }) {
  const [mail, setMail] = useState<Outcome<Preview> | null>(null)
  const [mobile, setMobile] = useState(false)
  const [full, setFull] = useState(false)
  // Once, for what was on the screen when it opened
  const [start] = useState(() => load)
  useEffect(() => {
    let open = true
    start().catch((): Outcome<Preview> => ({ ok: false, message: "The preview could not be loaded. Check your connection and try again." })).then((r) => open && setMail(r))
    return () => { open = false }
  }, [start])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); onClose() } }
    window.addEventListener("keydown", key, true)
    return () => window.removeEventListener("keydown", key, true)
  }, [onClose])

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className={cn("fixed inset-0 z-[70] flex items-center justify-center bg-ink/50", !full && "p-3 sm:p-6")} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cn("flex h-full w-full flex-col overflow-hidden bg-white text-ink", !full && "max-w-5xl rounded-2xl shadow-2xl")}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <h2 className="mr-auto text-[15px] font-semibold">{title} <span className="font-normal text-muted">with example values</span></h2>
          <DeviceSwitch mobile={mobile} onChange={setMobile} />
          {children}
          <button type="button" title={full ? "Leave full screen" : "Full screen"} aria-label={full ? "Leave full screen" : "Full screen"} onClick={() => setFull(!full)} className={tool}>{full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}</button>
          <button type="button" autoFocus title="Close" aria-label="Close preview" onClick={onClose} className={tool}><X aria-hidden /></button>
        </div>
        {!mail ? (
          <p role="status" className="flex flex-1 items-center justify-center gap-2 text-sm text-muted"><Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Making the email…</p>
        ) : !mail.ok ? (
          <p role="alert" className="flex flex-1 items-center justify-center p-6 text-center text-sm text-red-600">{mail.message}</p>
        ) : (
          <>
            <p className="break-words border-b border-line px-4 py-2.5 text-sm"><span className="text-muted">Subject: </span><b className="font-semibold">{mail.data.subject || "No subject"}</b></p>
            {onProblem && <Problems errors={mail.data.errors} warnings={mail.data.warnings} onPick={onProblem} />}
            <div className="min-h-0 flex-1 overflow-hidden bg-page">
              {/* No scripts, and links do nothing here */}
              <iframe title="Preview of the email" sandbox="" srcDoc={mail.data.html.replace("</head>", "<style>a{pointer-events:none}</style></head>")} className={cn("mx-auto block h-full bg-white", mobile ? "w-[375px] max-w-full border-x border-line" : "w-full")} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export function DeviceSwitch({ mobile, onChange }: { mobile: boolean; onChange: (mobile: boolean) => void }) {
  return (
    <div role="group" aria-label="Screen size" className="flex rounded-lg border border-line p-0.5">
      <button type="button" title="Desktop" aria-label="Desktop" aria-pressed={!mobile} onClick={() => onChange(false)} className={tool}><Monitor aria-hidden /></button>
      <button type="button" title="Mobile" aria-label="Mobile" aria-pressed={mobile} onClick={() => onChange(true)} className={tool}><Smartphone aria-hidden /></button>
    </div>
  )
}

/** What must be fixed, and what is worth a look. Those about a block lead to it. */
export function Problems({ errors, warnings, onPick }: { errors: Problem[]; warnings: Problem[]; onPick: (id: string) => void }) {
  if (!errors.length && !warnings.length) return <p className="flex items-center gap-2 border-b border-line bg-emerald-50 px-4 py-2 text-[13px] text-emerald-800"><CircleCheck className="h-4 w-4" aria-hidden /> No problems found</p>
  const all = [...errors.map((p) => ({ ...p, bad: true })), ...warnings.map((p) => ({ ...p, bad: false }))]
  return (
    <ul className="max-h-36 space-y-1 overflow-y-auto border-b border-line px-4 py-2.5 text-[13px]">
      {all.map((p, i) => (
        <li key={i} className={cn("flex items-start gap-2", p.bad ? "text-red-700" : "text-amber-800")}>
          {p.bad ? <CircleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" aria-label="Must be fixed" /> : <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-label="Worth a look" />}
          <span>{p.text} {p.id && <button type="button" onClick={() => onPick(p.id!)} className="font-semibold underline">Show it</button>}</span>
        </li>
      ))}
    </ul>
  )
}
