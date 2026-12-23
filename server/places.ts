import "server-only"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import type { Place } from "@/lib/places"

/*
 * Countries, their states and their cities for the address dropdowns.
 * Data: the JSON files of @countrystatecity/countries (ODbL-1.0, from the countries-states-cities database).
 * They are read straight from disk, one country at a time, and kept in memory. The package's own loader is not
 * used: it loads each file with a dynamic import(), and in `next dev` every such import counts as a changed
 * server module, so the page reloaded itself on every request.
 */

const DATA = path.join(process.cwd(), "node_modules", "@countrystatecity", "countries", "dist", "data")

// Codes from the data are short letters and digits (IN, MH, 01). Anything else never reaches the file lookup.
const CODE = /^[A-Za-z0-9]{1,10}$/
export const isPlaceCode = (v: string) => CODE.test(v)

const byName = (a: Place, b: Place) => a.name.localeCompare(b.name)
const readJson = async <T,>(file: string): Promise<T> => JSON.parse(await readFile(file, "utf8")) as T

// Folders are named "<Name>-<CODE>", for example India-IN and Maharashtra-MH: map each code to its folder.
const folders = new Map<string, Promise<Map<string, string>>>()
function foldersIn(dir: string): Promise<Map<string, string>> {
  let p = folders.get(dir)
  if (!p) {
    p = readdir(dir, { withFileTypes: true }).then((all) => {
      const map = new Map<string, string>()
      for (const d of all) if (d.isDirectory()) map.set(d.name.slice(d.name.lastIndexOf("-") + 1).toUpperCase(), d.name)
      return map
    })
    p.catch(() => folders.delete(dir))
    folders.set(dir, p)
  }
  return p
}

// Each list is read once, then served from memory.
const lists = new Map<string, Promise<Place[]>>()
function remember(key: string, load: () => Promise<Place[]>): Promise<Place[]> {
  let p = lists.get(key)
  if (!p) {
    p = load()
    p.catch(() => lists.delete(key))
    lists.set(key, p)
  }
  return p
}

export function countryList(): Promise<Place[]> {
  return remember("countries", async () => {
    const all = await readJson<{ name: string; iso2: string }[]>(path.join(DATA, "countries.json"))
    return all.filter((c) => c.iso2 && c.name).map((c) => ({ code: c.iso2, name: c.name })).sort(byName)
  })
}

export async function stateList(country: string): Promise<Place[]> {
  if (!isPlaceCode(country)) return []
  const code = country.toUpperCase()
  return remember(`states:${code}`, async () => {
    const dir = (await foldersIn(DATA)).get(code)
    if (!dir) return []
    const all = await readJson<{ id: number; name: string; iso2: string | null }[]>(path.join(DATA, dir, "states.json")).catch(() => [])
    const seen = new Set<string>()
    const out: Place[] = []
    for (const s of all) {
      const key = s.iso2 || String(s.id)
      if (!s.name || seen.has(key)) continue
      seen.add(key)
      out.push({ code: key, name: s.name })
    }
    return out.sort(byName)
  })
}

export async function cityList(country: string, state: string): Promise<Place[]> {
  if (!isPlaceCode(country) || !isPlaceCode(state)) return []
  const c = country.toUpperCase()
  const s = state.toUpperCase()
  return remember(`cities:${c}:${s}`, async () => {
    const countryDir = (await foldersIn(DATA)).get(c)
    if (!countryDir) return []
    const stateDir = (await foldersIn(path.join(DATA, countryDir))).get(s)
    if (!stateDir) return []
    const all = await readJson<{ name: string }[]>(path.join(DATA, countryDir, stateDir, "cities.json")).catch(() => [])
    // A state can list two places with the same name; the dropdown needs each name once.
    return [...new Set(all.map((x) => x.name).filter(Boolean))].map((name) => ({ code: name, name })).sort(byName)
  })
}
