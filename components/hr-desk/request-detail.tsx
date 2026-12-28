"use client"

import { useState } from "react"
import { Field, fieldCls, mainBtn, Panel, plainBtn } from "@/components/it-assets/panel"
import { Tag } from "@/components/it-assets/parts"
import { RunMessage } from "@/components/ui/run-message"
import { useRun } from "@/components/use-run"
import { MAX_TEXT, NOT_SET, STATUS, STATUSES, type RequestStatus } from "@/lib/hr-desk"
import { cn } from "@/lib/utils"
import { answerHrRequest, rateHrRequest } from "@/server/actions/hr-desk"
import type { RequestRow } from "@/server/hr-desk"
import { RequiredMark } from "@/components/ui/required-mark"

export const STATUS_TONE = { OPEN: "amber", IN_PROGRESS: "blue", COMPLETED: "green" } as const

const Line = ({ label, wide = false, children }: { label: string; wide?: boolean; children: React.ReactNode }) => (
  <div className={wide ? "col-span-2" : undefined}>
    <dt className="text-xs text-muted">{label}</dt>
    <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-ink">{children}</dd>
  </div>
)

/** Everything about one request. HR answers here, and the person rates the finished answer. */
export function RequestDetail({ orgSlug, isHr, request: r, onClose }: { orgSlug: string; isHr: boolean; request: RequestRow; onClose: () => void }) {
  const answer = useRun()
  return (
    <Panel title="HR support request" busy={answer.pending} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm font-semibold text-ink">
            {r.person.name} <span className="font-normal text-muted">#{r.person.code}</span>
          </p>
          {r.isPrivate && <Tag tone="violet">Private to HR</Tag>}
          <Tag tone={STATUS_TONE[r.status]}>{STATUS[r.status]}</Tag>
        </div>
        <dl className="grid grid-cols-2 gap-4">
          <Line label="HR category">{r.category}</Line>
          <Line label="Priority">{r.priority ?? NOT_SET}</Line>
          <Line label="Raised on">{`${r.raised.day}, ${r.raised.time}`}</Line>
          <Line label="Added time">{`${r.added.day}, ${r.added.time}${r.raisedBy ? ` by ${r.raisedBy}` : ""}`}</Line>
          <Line wide label="Description">{r.description}</Line>
          {r.proposedSolution && <Line wide label="Proposed solution">{r.proposedSolution}</Line>}
          {r.file && (
            <Line wide label="Attachment">
              <a href={`/api/hr-requests/${r.id}`} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">{r.file}</a>
            </Line>
          )}
          {!isHr && <Line wide label={r.respondedBy ? `Answer from ${r.respondedBy}` : "Answer"}>{r.resolution ?? "Waiting for HR"}</Line>}
        </dl>
        {/* A new version starts the form again with what is saved now. The message is kept above it. */}
        {isHr && <AnswerForm key={r.seen} orgSlug={orgSlug} request={r} answer={answer} />}
        {r.own && r.status === "COMPLETED" ? <Rating orgSlug={orgSlug} request={r} /> : r.rating && <p className="text-sm text-muted">Experience rating: {r.rating} of 5 ★</p>}
        <button type="button" disabled={answer.pending} onClick={onClose} className={plainBtn}>Close</button>
      </div>
    </Panel>
  )
}

function AnswerForm({ orgSlug, request: r, answer: { pending, message, run } }: { orgSlug: string; request: RequestRow; answer: ReturnType<typeof useRun> }) {
  const [status, setStatus] = useState<RequestStatus>(r.status === "OPEN" ? "IN_PROGRESS" : r.status)
  const [resolution, setResolution] = useState(r.resolution ?? "")
  return (
    <form
      className="space-y-4 rounded-xl border border-line bg-page/60 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        run(() => answerHrRequest(orgSlug, r.id, { status, resolution, seen: r.seen }))
      }}
    >
      <p className="text-sm font-semibold text-ink">
        HR response{r.respondedBy && <span className="font-normal text-muted"> · last by {r.respondedBy}</span>}
      </p>
      <Field label="Status">
        <select value={status} onChange={(e) => setStatus(e.target.value as RequestStatus)} className={fieldCls}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS[s]}</option>
          ))}
        </select>
      </Field>
      <Field label={<>Resolution or comments{status === "COMPLETED" && <RequiredMark />}</>}>
        <textarea rows={3} required={status === "COMPLETED"} maxLength={MAX_TEXT} value={resolution} onChange={(e) => setResolution(e.target.value)} className={`${fieldCls} h-auto py-2`} />
      </Field>
      <RunMessage message={message} />
      <button type="submit" disabled={pending} className={mainBtn}>{pending ? "Saving…" : "Save response"}</button>
    </form>
  )
}

function Rating({ orgSlug, request: r }: { orgSlug: string; request: RequestRow }) {
  const { pending, message, run } = useRun()
  return (
    <fieldset className="rounded-xl border border-line p-4">
      <legend className="px-1 text-sm font-semibold text-ink">Rate your experience with HR support</legend>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            disabled={pending}
            aria-pressed={r.rating === n}
            aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
            onClick={() => run(() => rateHrRequest(orgSlug, r.id, n))}
            className={cn("h-10 w-10 rounded-lg text-2xl leading-none hover:bg-page disabled:opacity-60", n <= (r.rating ?? 0) ? "text-amber-500" : "text-gray-300")}
          >
            ★
          </button>
        ))}
      </div>
      <RunMessage message={message} />
    </fieldset>
  )
}
