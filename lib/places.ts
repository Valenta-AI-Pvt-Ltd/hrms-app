/** One choice in an address dropdown: a country, state or city. For a city the code is its name. */
export type Place = { code: string; name: string }

/** The saved text matched to a choice, ignoring case and spaces, so "india " finds India. */
export function findPlace(list: Place[] | null | undefined, name: string | null | undefined): Place | null {
  const want = (name ?? "").trim().toLowerCase()
  if (!want || !list) return null
  return list.find((p) => p.name.toLowerCase() === want) ?? null
}

/** The choices that contain what was typed, best matches (names that start with it) first. */
export function filterPlaces(list: Place[], typed: string, max = 100): { shown: Place[]; more: number } {
  const q = typed.trim().toLowerCase()
  if (!q) return { shown: list.slice(0, max), more: Math.max(0, list.length - max) }
  const starts: Place[] = []
  const contains: Place[] = []
  for (const p of list) {
    const n = p.name.toLowerCase()
    if (n.startsWith(q)) starts.push(p)
    else if (n.includes(q)) contains.push(p)
  }
  const found = [...starts, ...contains]
  return { shown: found.slice(0, max), more: Math.max(0, found.length - max) }
}
