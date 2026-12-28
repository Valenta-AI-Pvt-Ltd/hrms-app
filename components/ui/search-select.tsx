"use client"

import { useId, useState } from "react"
import { ChevronDown, Loader2 } from "lucide-react"
import { RequiredMark } from "@/components/ui/required-mark"
import { filterPlaces, type Place } from "@/lib/places"
import { cn } from "@/lib/utils"

/**
 * A dropdown you can type into to search. Shows the chosen name; focus it and type to narrow the list,
 * then pick with the mouse or the arrow keys and Enter. A saved value that is not in the list still shows.
 */
export function SearchSelect({ label, placeholder, value, options, onChange, loading = false, disabled = false, emptyText = "No matches", inputCls, required = false }: {
  label: string
  placeholder: string
  value: string
  options: Place[]
  onChange: (name: string) => void
  loading?: boolean
  disabled?: boolean
  emptyText?: string
  inputCls: string
  required?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [active, setActive] = useState(0)
  // Enter picks only after the person typed or moved with the arrows, so it never replaces the value by itself
  const [chose, setChose] = useState(false)
  const off = disabled || loading
  const { shown, more } = filterPlaces(options, text)
  const listOpen = open && !off

  function pick(p: Place) {
    onChange(p.name)
    setOpen(false)
    setText("")
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape" && listOpen) {
      e.preventDefault() // closes the list, not the page or a drawer
      setOpen(false)
      setText("")
      return
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      if (!listOpen) { setOpen(true); return }
      if (shown.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length)
      setChose(true)
    } else if (e.key === "Enter" && listOpen) {
      e.preventDefault() // never submits the form around it
      if (chose && shown[active]) pick(shown[active])
      else { setOpen(false); setText("") } // nothing chosen yet: keep the value
    }
  }

  return (
    <div className="relative">
      <label htmlFor={id} className="block text-[13px] font-semibold text-ink">{label}{required && <RequiredMark />}</label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={listOpen}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={listOpen && shown.length ? `${id}-${active}` : undefined}
          autoComplete="off"
          disabled={off}
          // While searching, the box holds what is typed; the chosen name moves to the placeholder.
          value={listOpen ? text : value}
          placeholder={loading ? "Loading…" : listOpen && value ? value : placeholder}
          onChange={(e) => { setText(e.target.value); setActive(0); setOpen(true); setChose(true) }}
          onFocus={() => { setText(""); setActive(0); setOpen(true); setChose(false) }}
          onClick={() => setOpen(true)}
          onBlur={() => { setOpen(false); setText("") }}
          onKeyDown={onKeyDown}
          className={cn(inputCls, "pr-9 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-muted")}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 mt-[3px] -translate-y-1/2 text-muted" aria-hidden>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </div>
      {listOpen && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border border-line bg-white py-1 shadow-lg">
          {shown.map((p, i) => (
            <li
              key={p.code}
              id={`${id}-${i}`}
              role="option"
              aria-selected={p.name === value}
              onMouseDown={(e) => e.preventDefault()} // keep focus so blur does not close the list first
              onClick={() => pick(p)}
              onMouseEnter={() => setActive(i)}
              className={cn("cursor-pointer truncate px-3 py-2 text-sm text-ink", i === active && "bg-brand-tint", p.name === value && "font-semibold")}
            >
              {p.name}
            </li>
          ))}
          {!shown.length && <li className="px-3 py-2 text-sm text-muted">{emptyText}</li>}
          {more > 0 && <li className="px-3 py-2 text-xs text-muted">{more} more: type to narrow the list</li>}
        </ul>
      )}
    </div>
  )
}
