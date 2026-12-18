"use client"

import { useRouter } from "next/navigation"

export function YearSelect({ year, options }: { year: number; options: { year: number; href: string }[] }) {
  const router = useRouter()
  return (
    <select
      aria-label="Year"
      value={year}
      onChange={(e) => {
        const to = options.find((o) => String(o.year) === e.target.value)
        if (to) router.push(to.href)
      }}
      className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-ink"
    >
      {options.map((o) => (
        <option key={o.year} value={o.year}>
          {o.year}
        </option>
      ))}
    </select>
  )
}
