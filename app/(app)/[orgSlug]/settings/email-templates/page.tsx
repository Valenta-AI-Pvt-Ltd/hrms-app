import Link from "next/link"
import { ChevronRight, Mail } from "lucide-react"
import { NewTemplateButton } from "@/components/email-templates/event-templates"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole } from "@/lib/access"
import { getDisplay } from "@/lib/preferences"
import { EMAIL_EVENTS } from "@/lib/email-templates"
import { mailIsOn } from "@/lib/mail"
import { cn } from "@/lib/utils"
import { listEvents, type EventRow } from "@/server/email-templates"

export const metadata = { title: "Email templates" }

const pill = "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"

/** The template that is sent, as a name and how it stands. */
function inUse(row: EventRow): { name: string; note?: string; tone: string } {
  const d = row.designs.find((x) => x.status === "used" || x.status === "changed")
  if (!d) return { name: "Original", tone: "text-muted" }
  return { name: d.name, note: d.status === "changed" ? "Changes not published" : undefined, tone: "text-ink" }
}

export default async function EmailTemplatesPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ group?: string }> }) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams])
  const actor = await requirePageRole(orgSlug, ["SUPER_ADMIN", "HR_ADMIN"])
  const header = <SettingsHeader icon={Mail} title="Email templates" description="Every email the app sends, and the event that sends it. Design your own version, and choose who else gets it." />
  if (actor.sandbox) {
    return <>{header}<p className="rounded-2xl border border-line bg-white p-5 text-sm text-muted">Email templates cannot be changed in a sandbox. Emails here use your company’s templates and are kept, not sent.</p></>
  }
  const [rows, show] = await Promise.all([listEvents(actor), getDisplay()])
  const groups = [...new Set(EMAIL_EVENTS.map((e) => e.group))]
  const group = groups.find((g) => g === sp.group) ?? ""
  const shown = EMAIL_EVENTS.filter((e) => !group || e.group === group)
  const base = `/${orgSlug}/settings/email-templates`
  const chip = (on: boolean) => cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold", on ? "border-brand bg-brand-tint text-ink" : "border-line bg-white text-ink hover:border-brand")
  const count = (g: string) => EMAIL_EVENTS.filter((e) => !g || e.group === g).length

  return (
    <>
      {header}
      {!mailIsOn() && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">Email is not set up on the server yet, so nothing is sent. You can still prepare the templates.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Categories" className="flex flex-wrap gap-2">
          {["", ...groups].map((g) => (
            <Link key={g || "all"} href={g ? `${base}?group=${encodeURIComponent(g)}` : base} aria-current={g === group ? "page" : undefined} className={chip(g === group)}>
              {g || "All emails"}<span className="rounded-full bg-page px-1.5 text-[11px] font-semibold tabular-nums text-muted">{count(g)}</span>
            </Link>
          ))}
        </nav>
        <NewTemplateButton orgSlug={orgSlug} rows={rows} />
      </div>

      <section aria-label={group || "All emails"} className="overflow-hidden rounded-2xl border border-line bg-white">
        <header className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-2.5 pt-[18px]">
          <h2 className="text-base font-bold text-ink">{group || "All emails"}</h2>
          <p className="text-[13px] text-muted">Open an email to see its templates, choose the one to send and who gets it.</p>
        </header>
        <div className="px-2 pb-2">
          <table className="w-full text-sm text-ink">
            <caption className="sr-only">Emails the app sends</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th scope="col" className="px-3 py-2.5 font-semibold">Email</th>
                <th scope="col" className="hidden px-3 py-2.5 font-semibold lg:table-cell">Sent to</th>
                <th scope="col" className="hidden whitespace-nowrap px-3 py-2.5 font-semibold md:table-cell">Template in use</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">Status</th>
                <th scope="col" className="hidden whitespace-nowrap px-3 py-2.5 font-semibold lg:table-cell">Last change</th>
                <th scope="col" className="w-8 px-2 py-2.5"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => {
                const row = rows.find((r) => r.key === e.key)!
                const use = inUse(row)
                const last = row.designs[0]
                const href = `${base}/${e.key}`
                return (
                  <tr key={e.key} className="group relative border-b border-[#f1f3f5] last:border-0 hover:bg-[#f8fafb]">
                    <th scope="row" className="max-w-md px-3 py-3 text-left align-top font-normal">
                      {/* The whole row opens the email; the link carries the name for screen readers */}
                      <Link href={href} className="font-semibold text-ink after:absolute after:inset-0 group-hover:text-brand">{e.title}</Link>
                      <span title={e.when} className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted">{e.when}</span>
                      <span className="mt-1 block text-xs text-muted md:hidden">Template: {use.name}</span>
                    </th>
                    <td className="hidden max-w-56 px-3 py-3 align-top text-[13px] lg:table-cell">{e.to}{row.to.length > 0 && <span className="text-muted">, {row.to.join(", ")}</span>}{row.cc.length > 0 && <span className="mt-0.5 block text-xs text-muted">CC {row.cc.join(", ")}</span>}</td>
                    <td className="hidden px-3 py-3 align-top md:table-cell">
                      <span className={cn("font-medium", use.tone)}>{use.name}</span>
                      {use.note && <span className="mt-0.5 block text-xs text-amber-800">{use.note}</span>}
                      {row.designs.length > 0 && <span className="mt-0.5 block text-xs text-muted">{row.designs.length} {row.designs.length === 1 ? "template" : "templates"} of yours</span>}
                    </td>
                    <td className="px-3 py-3 align-top"><span className={cn(pill, row.enabled ? "bg-emerald-50 text-emerald-800" : "bg-page text-muted")}>{e.always ? "Always on" : row.enabled ? "On" : "Off"}</span></td>
                    <td className="hidden whitespace-nowrap px-3 py-3 align-top text-[13px] lg:table-cell">{last ? <>{show.on(last.updatedAt)}<span className="block text-xs text-muted">{last.updatedBy}</span></> : <span className="text-muted">–</span>}</td>
                    <td className="px-2 py-3 align-top"><ChevronRight className="h-4 w-4 text-muted group-hover:text-brand" aria-hidden /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
