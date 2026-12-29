import Link from "next/link"
import { notFound } from "next/navigation"
import { History } from "lucide-react"
import { Deployments } from "@/components/sandbox/history"
import { card, Empty, Pager, SandboxTabs } from "@/components/sandbox/parts"
import { SettingsHeader } from "@/components/settings/settings-header"
import { requirePageRole, SANDBOX_ROLES } from "@/lib/access"
import { getDisplay } from "@/lib/preferences"
import { cn } from "@/lib/utils"
import { deploymentHistory, eventHistory } from "@/server/sandbox/pages"

export const metadata = { title: "Sandbox history" }

export default async function SandboxHistoryPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ view?: string; page?: string }> }) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams])
  const actor = await requirePageRole(orgSlug, SANDBOX_ROLES)
  if (actor.sandbox) notFound()
  const all = sp.view === "all"
  const base = `/${orgSlug}/settings/sandbox/history`
  const tab = (on: boolean) => cn("inline-flex h-9 items-center rounded-full border px-4 text-[13px] font-semibold", on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-brand")
  return (
    <>
      <SettingsHeader icon={History} title="Sandbox history" description="Who changed, checked, published and undid what, and when. The history stays after a sandbox is reset or archived." />
      <SandboxTabs orgSlug={orgSlug} page="history" />
      <nav aria-label="Kind of history" className="flex gap-2">
        <Link href={base} aria-current={all ? undefined : "page"} className={tab(!all)}>Published</Link>
        <Link href={`${base}?view=all`} aria-current={all ? "page" : undefined} className={tab(all)}>Everything</Link>
      </nav>
      {all ? <Events data={await eventHistory(actor, Number(sp.page))} base={`${base}?view=all`} /> : <Published orgSlug={orgSlug} base={base} data={await deploymentHistory(actor, Number(sp.page))} />}
    </>
  )
}

function Published({ orgSlug, base, data }: { orgSlug: string; base: string; data: Awaited<ReturnType<typeof deploymentHistory>> }) {
  return <><Deployments orgSlug={orgSlug} data={data} /><Pager base={base} page={data.page} pages={data.pages} /></>
}

async function Events({ data, base }: { data: Awaited<ReturnType<typeof eventHistory>>; base: string }) {
  const show = await getDisplay()
  if (!data.rows.length) return <Empty title="Nothing has happened yet" />
  return (
    <>
      <ul className={cn(card, "divide-y divide-line py-1")}>
        {data.rows.map((e) => (
          <li key={e.id} className="flex flex-col gap-0.5 py-3 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-6">
            <span className="min-w-0"><span className={cn("font-semibold", e.ok ? "text-ink" : "text-red-700")}>{e.label}</span>{e.detail && <span className="block break-words text-muted">{e.detail}</span>}</span>
            <span className="flex-shrink-0 text-xs text-muted sm:text-right">{e.by}<span className="sm:block"><span className="sm:hidden"> · </span>{show.dateTime(new Date(e.at))}</span><span className="sm:block"><span className="sm:hidden"> · </span>{e.sandbox}</span></span>
          </li>
        ))}
      </ul>
      <Pager base={base} page={data.page} pages={data.pages} />
    </>
  )
}
