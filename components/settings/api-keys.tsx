"use client"

import { useState, useTransition } from "react"
import { Check, Copy, KeyRound } from "lucide-react"
import { fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { createApiKey, revokeApiKey, type KeyResult } from "@/server/actions/api-keys"
import { cn } from "@/lib/utils"

export type KeyRow = { id: string; name: string; prefix: string; by: string; created: string; used: string | null; revoked: string | null }
const card = "rounded-2xl border border-line bg-white p-5 sm:p-6"

const EXAMPLE = `curl -X POST https://YOUR-APP/api/v1/employees/bulk \\
  -H "Authorization: Bearer hrms_xxxxxxxxxxxx_..." \\
  -H "Content-Type: application/json" \\
  -d '{"dryRun": true, "employees": [{"firstName": "Asha", "lastName": "Rao", "email": "asha.rao@example.com", "designation": "Analyst", "department": "Sales", "location": "Pune", "joinDate": "2027-01-05"}]}'`

/** Make a key, see it once, and revoke keys. */
export function ApiKeys({ orgSlug, keys }: { orgSlug: string; keys: KeyRow[] }) {
  const [name, setName] = useState("")
  const [result, setResult] = useState<KeyResult | null>(null)
  const [copied, setCopied] = useState(false)
  const [pending, start] = useTransition()
  const [confirm, setConfirm] = useState<string | null>(null)
  const act = (fn: () => Promise<KeyResult>) => start(async () => { setResult(await fn().catch(() => ({ ok: false, message: "Check your connection and try again." }) as KeyResult)); setConfirm(null) })
  const fresh = result?.ok && result.key ? result.key : null
  const active = keys.filter((k) => !k.revoked)

  return (
    <>
      <section className={card}>
        <h3 className="text-[15px] font-semibold text-ink">New key</h3>
        <p className="mt-0.5 text-sm text-muted">A key can add employees to this workspace with the same rules as Import employees. Treat it like a password.</p>
        <form className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); act(async () => { const r = await createApiKey(orgSlug, name); if (r.ok) setName(""); return r }) }}>
          <label className="block flex-1 text-[13px] font-semibold text-ink">Name<input id="api-key-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="For example: Payroll system" className={fieldCls} /></label>
          <button type="submit" disabled={pending || !name.trim()} className={cn(mainBtn, "h-10")}><KeyRound aria-hidden /> {pending ? "Working…" : "Create key"}</button>
        </form>
        {fresh && (
          <div role="status" className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">Copy this key now. It is not shown again.</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <code className="min-w-0 flex-1 break-all rounded-lg bg-white px-3 py-2 font-mono text-[13px] text-ink ring-1 ring-amber-200">{fresh}</code>
              <button type="button" onClick={() => { void navigator.clipboard.writeText(fresh).then(() => setCopied(true)) }} className={plainBtn}>{copied ? <><Check aria-hidden /> Copied</> : <><Copy aria-hidden /> Copy</>}</button>
            </div>
          </div>
        )}
        {result && !fresh && <p role={result.ok ? "status" : "alert"} className={cn("mt-3 text-sm", result.ok ? "text-emerald-800" : "text-red-600")}>{result.message}</p>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="border-b border-line px-5 py-4 sm:px-6"><h3 className="text-[15px] font-semibold text-ink">Keys</h3><p className="text-xs text-muted">{active.length} active. A key stops working at once when it is revoked, or when the Super Admin who made it loses that role.</p></div>
        {keys.length === 0 ? <p className="px-6 py-10 text-center text-sm text-muted">No keys yet.</p> : (
          <ul className="divide-y divide-line">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">{k.name}<span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", k.revoked ? "bg-page text-muted" : "bg-emerald-50 text-emerald-800")}>{k.revoked ? `Revoked ${k.revoked}` : "Active"}</span></p>
                  <p className="mt-0.5 font-mono text-xs text-muted">hrms_{k.prefix}_…</p>
                  <p className="mt-0.5 text-xs text-muted">Made by {k.by} on {k.created}. {k.used ? `Last used ${k.used}.` : "Never used."}</p>
                </div>
                {!k.revoked && (confirm === k.id
                  ? <div className="flex gap-2"><button type="button" disabled={pending} onClick={() => act(() => revokeApiKey(orgSlug, k.id))} className="inline-flex h-9 items-center rounded-full bg-red-600 px-4 text-[13px] font-semibold text-white hover:bg-red-700 disabled:opacity-60">Revoke now</button><button type="button" onClick={() => setConfirm(null)} className={plainBtn}>Keep</button></div>
                  : <button type="button" onClick={() => setConfirm(k.id)} className={plainBtn}>Revoke</button>)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h3 className="text-[15px] font-semibold text-ink">How to use it</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink">
          <li>Send a POST to <code className="font-mono text-[13px]">/api/v1/employees/bulk</code> with the key in the Authorization header.</li>
          <li>Up to 500 employees a call. Required: firstName, lastName, email, designation, department, location, joinDate (YYYY-MM-DD).</li>
          <li>Try with <code className="font-mono text-[13px]">&quot;dryRun&quot;: true</code> first. Rows with problems are skipped and listed by their index; the others are saved.</li>
        </ol>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-ink p-4 font-mono text-xs leading-relaxed text-white">{EXAMPLE}</pre>
      </section>
    </>
  )
}
