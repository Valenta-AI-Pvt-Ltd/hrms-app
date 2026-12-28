"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Search } from "lucide-react"

type Suggestion = { id: string; name: string; designation: string }

type Props = {
  orgSlug: string
  defaultValue: string
  view?: string
  department?: string
  location?: string
}

export function DirectorySearch({ orgSlug, defaultValue, view, department, location }: Props) {
  const router = useRouter()
  const [value, setValue] = useState(defaultValue)
  const [items, setItems] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const boxRef = useRef<HTMLDivElement>(null)

  const text = value.trim()
  const shown = text.length >= 2 ? items : []

  // Ask for suggestions 250 ms after the person stops typing
  useEffect(() => {
    if (text.length < 2) return
    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/people-suggest?q=${encodeURIComponent(text)}`, { signal: ctrl.signal })
        if (!res.ok) return
        const data = (await res.json()) as { people?: Suggestion[] }
        setItems(Array.isArray(data.people) ? data.people : [])
        setActive(-1)
      } catch {
        // a cancelled or failed request just means there are no suggestions
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [text])

  // Close the list when the person clicks somewhere else
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [])

  function pick(s: Suggestion) {
    setOpen(false)
    router.push(`/${orgSlug}/people/${s.id}`)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false)
      return
    }
    if (!open || shown.length === 0) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((a) => (a + 1) % shown.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((a) => (a <= 0 ? shown.length - 1 : a - 1))
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault()
      pick(shown[active])
    }
  }

  return (
    <div ref={boxRef} className="relative">
      <form className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-gray-400" aria-hidden />
        <input
          aria-label="Search people"
          name="q"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          placeholder="Search by name, role, code or department"
          role="combobox"
          aria-expanded={open && shown.length > 0}
          aria-controls="people-suggestions"
          className="h-11 w-full rounded-xl border border-brand-light/50 bg-white pl-10 pr-4 text-sm text-ink shadow-sm shadow-ink/[0.03] placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
          style={{ paddingLeft: 40 }}
        />
        {view && <input type="hidden" name="view" value={view} />}
        {department && <input type="hidden" name="department" value={department} />}
        {location && <input type="hidden" name="location" value={location} />}
      </form>

      {open && shown.length > 0 && (
        <ul
          id="people-suggestions"
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-1.5 overflow-hidden rounded-2xl border border-brand-light/40 bg-white shadow-[0_20px_50px_rgba(10,39,53,0.15)]"
        >
          {shown.map((s, i) => (
            <li key={s.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm ${
                  i === active ? "bg-brand-tint" : "hover:bg-page"
                }`}
              >
                <span className="truncate font-medium text-ink">{s.name}</span>
                <span className="truncate text-xs text-muted">{s.designation}</span>
              </button>
            </li>
          ))}
          <li role="presentation" className="border-t border-line bg-page px-4 py-1.5 text-xs text-muted">
            Press Enter to search the whole list
          </li>
        </ul>
      )}
    </div>
  )
}
