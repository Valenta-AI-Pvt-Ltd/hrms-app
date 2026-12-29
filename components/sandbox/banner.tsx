"use client"

import Link from "next/link"
import { FlaskConical, GitCompare, LogOut } from "lucide-react"
import { useMove } from "@/components/sandbox/use-move"
import { actAsAction, leaveSandboxAction } from "@/server/actions/sandbox"

type Person = { id: string; name: string; role: string }
const btn = "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-3.5 text-[13px] font-semibold text-white hover:bg-ink/85 disabled:opacity-60 [&>svg]:h-4 [&>svg]:w-4"

/** Stays in view above every page of a sandbox, so nobody can mistake it for the real company. */
export function SandboxBanner({ orgSlug, name, people, me }: { orgSlug: string; name: string; people: Person[]; me: string }) {
  const { pending, error, go } = useMove()
  const roleName = (r: string) => r.replace(/_/g, " ").toLowerCase()
  return (
    <section aria-label="Sandbox" className="sticky top-14 z-10 border-b-2 border-amber-500 bg-amber-300 text-ink print:static">
      <div className="mx-auto flex w-full max-w-[1920px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
        <p className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-sm">
          <FlaskConical className="h-5 w-5 flex-shrink-0" aria-hidden />
          <span className="min-w-0"><Link href={`/${orgSlug}/settings/sandbox`} className="font-bold underline-offset-2 hover:underline">Sandbox: {name}</Link><span className="hidden md:inline"> · Nothing here reaches your real company, and no email is sent.</span></span>
        </p>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <label className="flex items-center gap-2 text-[13px] font-semibold">
            Acting as
            <select value={me} disabled={pending} onChange={(e) => go(() => actAsAction(orgSlug, e.target.value))} className="h-9 max-w-[16rem] rounded-full border border-ink/30 bg-white px-3 text-[13px] font-medium">
              {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({roleName(p.role)})</option>)}
            </select>
          </label>
          <button type="button" disabled={pending} onClick={() => go(() => leaveSandboxAction(orgSlug, "changes"))} className={btn}><GitCompare aria-hidden />Compare</button>
          <button type="button" disabled={pending} onClick={() => go(() => leaveSandboxAction(orgSlug))} className={btn}><LogOut aria-hidden />{pending ? "Switching…" : "Exit sandbox"}</button>
        </div>
        {error && <p role="alert" className="w-full text-sm font-semibold text-red-800">{error}</p>}
      </div>
    </section>
  )
}
