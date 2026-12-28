"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useEffect, useId, useState } from "react"
import { cn } from "@/lib/utils"
import { fieldCls } from "./panel"

export type Picked = { id: string; name: string } | null
type Found = { id: string; name: string; designation: string }

/** Type a name and choose the person. Changing the text afterwards takes the choice away. */
export function PersonPicker({ label, placeholder, value, onChange, hideLabel = false, required = false }: {
  label: string
  placeholder: string
  value: Picked
  onChange: (p: Picked) => void
  hideLabel?: boolean
  /** Show the red * after the label: a person must be chosen. */
  required?: boolean
}) {
  const id = useId()
  const [text, setText] = useState(value?.name ?? "")
  const [found, setFound] = useState<{ for: string; people: Found[] } | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const asked = text.trim()
  const people = open && !value && found?.for === asked ? found.people : null

  useEffect(() => {
    if (value || asked.length < 2) return
    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/people-suggest?q=${encodeURIComponent(asked)}`, { signal: ctrl.signal })
        if (!res.ok) return
        const data = (await res.json()) as { people?: Found[] }
        setFound({ for: asked, people: data.people ?? [] })
        setActive(0)
      } catch {
        // a cancelled or failed request just means there are no suggestions
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [asked, value])

  function pick(p: Found) {
    setText(p.name)
    setOpen(false)
    onChange({ id: p.id, name: p.name })
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape" && people) {
      e.preventDefault() // closes the list, not the window
      setOpen(false)
    }
    if (!people?.length) return
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + people.length) % people.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      pick(people[active])
    }
  }

  return (
    <div className="relative">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "block text-[13px] font-semibold text-ink"}>{label}{required && <RequiredMark />}</label>
      <input
        id={id}
        role="combobox"
        aria-expanded={!!people}
        aria-controls={`${id}-list`}
        aria-activedescendant={people?.length ? `${id}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          if (value) onChange(null)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className={cn(fieldCls, hideLabel && "mt-0")}
      />
      {people && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border border-line bg-white py-1 shadow-lg">
          {people.map((p, i) => (
            <li
              key={p.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
              onMouseEnter={() => setActive(i)}
              className={cn("cursor-pointer px-3 py-2 text-sm", i === active && "bg-brand-tint")}
            >
              <span className="block truncate font-medium text-ink">{p.name}</span>
              <span className="block truncate text-xs text-muted">{p.designation}</span>
            </li>
          ))}
          {!people.length && <li className="px-3 py-2 text-sm text-muted">Nobody found</li>}
        </ul>
      )}
    </div>
  )
}
