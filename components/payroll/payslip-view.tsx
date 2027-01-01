"use client"

import { useRouter } from "next/navigation"
import { FileText, Send } from "lucide-react"
import { mainBtn, plainBtn } from "@/components/it-assets/panel"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { publishPayslips } from "@/server/actions/payroll/payslips"

export const slipUrl = (orgSlug: string, id: string) => `/api/payroll/payslips/${id}?orgSlug=${encodeURIComponent(orgSlug)}`
const OpenPdf = ({ orgSlug, id }: { orgSlug: string; id: string }) => <a href={slipUrl(orgSlug, id)} target="_blank" rel="noreferrer" className={plainBtn}><FileText aria-hidden /> Open the payslip</a>

/** Shown when the month is locked: gives the payslips to the people. */
export function PublishBox({ orgSlug, runId, payslips: p }: { orgSlug: string; runId: string; payslips: { published: number; people: number } }) {
  const router = useRouter(), { pending, message, run } = useRun(), left = p.people - p.published
  return (
    <section aria-label="Payslips" className="rounded-2xl border border-line bg-white p-4 text-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div>
          <h2 className="font-semibold text-ink">Payslips</h2>
          <p className="mt-0.5 text-muted">{left ? `${p.published} of ${p.people} are published. Each person then sees only their own, and gets a notice without the amount.` : `All ${p.people} are published. People find them in My pay.`}</p>
        </div>
        {left > 0 && <button type="button" disabled={pending} className={`${mainBtn} sm:ml-auto`} onClick={() => run(() => publishPayslips(orgSlug, { runId }), () => router.refresh())}><Send aria-hidden /> {pending ? "Publishing…" : p.published ? `Publish the other ${left}` : "Publish all payslips"}</button>}
      </div>
      <RunMessage message={message} onlyErrors />
    </section>
  )
}

/** In the panel of one person */
export function SlipButtons({ orgSlug, runId, employeeId, slip, onDone }: { orgSlug: string; runId: string; employeeId: string; slip: { id: string; published: boolean }; onDone: () => void }) {
  const router = useRouter(), { pending, message, run } = useRun()
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <OpenPdf orgSlug={orgSlug} id={slip.id} />
        {!slip.published && <button type="button" disabled={pending} className={plainBtn} onClick={() => run(() => publishPayslips(orgSlug, { runId, employeeIds: [employeeId] }), () => { onDone(); router.refresh() })}><Send aria-hidden /> {pending ? "Publishing…" : "Publish this payslip"}</button>}
      </div>
      <p className="text-xs text-muted">{slip.published ? "This person can see the payslip in My pay." : "This person cannot see the payslip yet."}</p>
      <RunMessage message={message} onlyErrors />
    </div>
  )
}
