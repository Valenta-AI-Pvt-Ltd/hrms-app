"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Plus, Target, X } from "lucide-react"
import { GoalForm } from "./goal-form"
import { cn } from "@/lib/utils"

/** "Add goal" button that opens the goal form in a dialog (a bottom sheet on phones). */
export function AddGoal({ orgSlug, variant = "primary" }: { orgSlug: string; variant?: "primary" | "outline" }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [open])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold",
          variant === "primary" ? "bg-brand text-white shadow-sm shadow-brand/30 hover:bg-brand-dark" : "mt-4 border border-gray-300 bg-white text-ink hover:border-brand hover:text-brand"
        )}
      >
        <Plus className="h-4 w-4" aria-hidden /> Add goal
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center text-left sm:items-center sm:p-6">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} aria-hidden />
          <div role="dialog" aria-modal="true" aria-labelledby="add-goal-title" className="relative max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-xl sm:rounded-2xl sm:p-6">
            <div className="-mx-5 -mt-5 mb-5 flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:-mx-6 sm:-mt-6 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-tint text-brand" aria-hidden>
                  <Target className="h-5 w-5" />
                </span>
                <div>
                  <h2 id="add-goal-title" className="text-base font-semibold text-ink">Add a goal</h2>
                  <p className="text-sm text-muted">Set a target you can measure and a date to reach it.</p>
                </div>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-page" aria-label="Close">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <GoalForm orgSlug={orgSlug} onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
