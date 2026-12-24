// The look of the small forms in the leave tracker
import { RequiredMark } from "@/components/ui/required-mark"

export const inputClass =
  "h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
export const primaryButton = "inline-flex h-10 items-center rounded-full bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
export const secondaryButton = "inline-flex h-10 items-center rounded-full border border-ink px-5 text-sm font-semibold text-ink hover:bg-page disabled:opacity-60"

export function Field({ id, label, required = false, children }: { id: string; label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
        {label}
        {required && <RequiredMark />}
      </label>
      {children}
    </div>
  )
}
