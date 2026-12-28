"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { adjustLeaveBalance } from "@/server/actions/leave-types"
import { RequiredMark } from "@/components/ui/required-mark"

type Props = {
  orgSlug: string
  employeeId: string
  types: { id: string; name: string }[]
}

/** HR adds or removes days on one person's balance for this year, with a reason. */
export function AdjustLeave({ orgSlug, employeeId, types }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [typeId, setTypeId] = useState(types[0]?.id ?? "")
  const [days, setDays] = useState("")
  const [reason, setReason] = useState("")
  const [result, setResult] = useState<{ ok: boolean; message?: string } | null>(null)
  const [pending, start] = useTransition()

  if (!open)
    return (
      <div>
      {result?.ok && <p role="status" className="mt-3 text-xs text-green-700">{result.message}</p>}
      <button
        type="button"
        onClick={() => { setOpen(true); setResult(null) }}
        className="mt-3 text-xs font-medium text-gray-600 underline hover:text-gray-900"
      >
        Adjust a balance
      </button>
      </div>
    )

  function submit(e: React.FormEvent) {
    e.preventDefault()
    start(async () => {
      const r = await adjustLeaveBalance(orgSlug, { employeeId, leaveTypeId: typeId, days: Number(days), reason })
      setResult(r)
      if (r.ok) {
        setDays("")
        setReason("")
        setOpen(false)
        router.refresh()
      }
    })
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2 rounded-lg border border-gray-200 p-3">
      <div className="flex gap-2">
        <label className="flex-1 text-xs text-gray-600">
          Leave type
          <select
            value={typeId}
            onChange={(e) => setTypeId(e.target.value)}
            className="mt-1 w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
          >
            {types.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
        <label className="w-28 text-xs text-gray-600">
          Days (+/−)<RequiredMark />
          <input
            type="number"
            step="0.5"
            required
            value={days}
            onChange={(e) => setDays(e.target.value)}
            placeholder="2 or -1"
            className="mt-1 w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
          />
        </label>
      </div>
      <label className="block text-xs text-gray-600">
        Reason (kept in the audit log)<RequiredMark />
        <input
          required
          minLength={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1 w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
        />
      </label>
      {result && !result.ok && <p role="alert" className="text-xs text-red-600">{result.message}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save adjustment"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 text-xs text-gray-600">
          Cancel
        </button>
      </div>
    </form>
  )
}
