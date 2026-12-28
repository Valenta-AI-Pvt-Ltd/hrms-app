"use client"

import { useState } from "react"
import { Eye, EyeOff, type LucideIcon } from "lucide-react"
import { inputClass, labelClass } from "@/components/auth/auth-shell"
import { RequiredMark } from "@/components/ui/required-mark"

type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & {
  id: string
  label: string
  icon: LucideIcon
  hint?: React.ReactNode
  /** Something shown at the right end of the label row, e.g. a "Forgot password?" link */
  labelAction?: React.ReactNode
}

// A field with the required attribute gets the red * after its label.
function LabelRow({ id, label, action, required }: { id: string; label: string; action?: React.ReactNode; required?: boolean }) {
  if (!action) return <label htmlFor={id} className={labelClass}>{label}{required && <RequiredMark />}</label>
  return (
    <div className="flex items-baseline justify-between gap-3 mb-1.5">
      <label htmlFor={id} className={`${labelClass} !mb-0`}>{label}{required && <RequiredMark />}</label>
      {action}
    </div>
  )
}

/** Labelled input with an icon on the left. */
// Fixed spacing so the icon never sits on top of the text, whatever the CSS build state.
const ICON_STYLE: React.CSSProperties = { position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", width: 18, height: 18 }
const INPUT_PAD_LEFT = 44

export function IconField({ id, label, icon: Icon, hint, labelAction, className, style, ...input }: FieldProps) {
  return (
    <div>
      <LabelRow id={id} label={label} action={labelAction} required={!!input.required} />
      <div className="relative">
        <Icon style={ICON_STYLE} className="pointer-events-none text-gray-400" aria-hidden />
        <input
          id={id}
          className={`${inputClass} ${className ?? ""}`}
          style={{ paddingLeft: INPUT_PAD_LEFT, ...style }}
          {...input}
        />
      </div>
      {hint}
    </div>
  )
}

/** Password input with a show / hide button. */
export function PasswordField({ id, label, icon: Icon, hint, labelAction, className, style, ...input }: FieldProps) {
  const [visible, setVisible] = useState(false)
  return (
    <div>
      <LabelRow id={id} label={label} action={labelAction} required={!!input.required} />
      <div className="relative">
        <Icon style={ICON_STYLE} className="pointer-events-none text-gray-400" aria-hidden />
        <input
          id={id}
          type={visible ? "text" : "password"}
          className={`${inputClass} ${className ?? ""}`}
          style={{ paddingLeft: INPUT_PAD_LEFT, paddingRight: 48, ...style }}
          {...input}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 rounded-md flex items-center justify-center text-gray-500 hover:text-ink hover:bg-page"
        >
          {visible ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
        </button>
      </div>
      {hint}
    </div>
  )
}
