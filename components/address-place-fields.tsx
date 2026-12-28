"use client"

import { useEffect, useState } from "react"
import { RequiredMark } from "@/components/ui/required-mark"
import { SearchSelect } from "@/components/ui/search-select"
import { findPlace, type Place } from "@/lib/places"

export type PlaceValues = { country: string; state: string; city: string }

// One request per list for the whole page visit. A failed request is forgotten, so the next try asks again.
// A request with no answer in 15 seconds counts as failed: without that, one stuck request (say, sent while the
// server restarted) would keep every later visit to the step loading forever.
const cache = new Map<string, Promise<Place[]>>()
const WAIT_MS = 15_000
function loadPlaces(url: string): Promise<Place[]> {
  let p = cache.get(url)
  if (!p) {
    p = fetch(url, { signal: AbortSignal.timeout(WAIT_MS) }).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status))
      return ((await res.json()) as { places?: Place[] }).places ?? []
    })
    p.catch(() => cache.delete(url))
    cache.set(url, p)
  }
  return p
}

type Loaded = { url: string; list: Place[] | null; failed: boolean }

/** The list behind one dropdown. url null means its parent is not chosen yet. */
function usePlaces(url: string | null) {
  const [got, setGot] = useState<Loaded | null>(null)
  useEffect(() => {
    if (!url) return
    let live = true
    loadPlaces(url).then(
      (list) => { if (live) setGot({ url, list, failed: false }) },
      () => { if (live) setGot({ url, list: null, failed: true }) }
    )
    return () => { live = false }
  }, [url])
  const mine = url && got?.url === url ? got : null
  return { list: mine?.list ?? null, loading: !!url && !mine, failed: !!mine?.failed }
}

/**
 * Country, then State, then City, each a searchable dropdown that lists only the places inside the one above.
 * Changing the country clears the state and city; changing the state clears the city. Where the list has
 * nothing (a country with no states, a state with no cities, or the list failed to load), the field becomes a
 * plain text box so the address can still be finished. Values are saved as names, as before.
 */
export function AddressPlaceFields({ values, onChange, inputCls, required = false }: {
  values: PlaceValues
  onChange: (patch: Partial<PlaceValues>) => void
  inputCls: string
  /** Show the red * on all three: they must be filled. */
  required?: boolean
}) {
  // v names the data version: change it when the lists change, so browsers drop lists they kept for a day.
  const countries = usePlaces("/api/places?v=2")
  const country = findPlace(countries.list, values.country)
  const states = usePlaces(country ? `/api/places?v=2&country=${encodeURIComponent(country.code)}` : null)
  const state = country ? findPlace(states.list, values.state) : null
  const cities = usePlaces(country && state ? `/api/places?v=2&country=${encodeURIComponent(country.code)}&state=${encodeURIComponent(state.code)}` : null)

  const setCountry = (name: string) => { if (name !== values.country) onChange({ country: name, state: "", city: "" }) }
  const setState = (name: string) => { if (name !== values.state) onChange({ state: name, city: "" }) }
  const setCity = (name: string) => onChange({ city: name })

  // What each dropdown below Country shows: wait for its parent, load, offer the list, or fall back to typing.
  // A saved name the list doesn't know (typed before the dropdowns existed) leaves the fields below it as text.
  type Mode = "locked" | "loading" | "list" | "text"
  const countryMode: Mode = countries.failed ? "text" : countries.loading ? "loading" : "list"
  const stateMode: Mode =
    !values.country.trim() ? "locked"
    : countryMode === "loading" || states.loading ? "loading"
    : !country || states.failed || !states.list?.length ? "text"
    : "list"
  const cityMode: Mode =
    !values.state.trim() ? "locked"
    : stateMode === "loading" || cities.loading ? "loading"
    : stateMode === "text" || !state || cities.failed || !cities.list?.length ? "text"
    : "list"

  return (
    <>
      {countryMode === "text" ? (
        <TextField label="Country" value={values.country} onChange={setCountry} inputCls={inputCls} required={required} placeholder="Type your country" note="Couldn't load the list of countries. Type it instead." />
      ) : (
        <SearchSelect label="Country" placeholder="Select country" value={values.country} options={countries.list ?? []} loading={countryMode === "loading"} onChange={setCountry} emptyText="No country matches" inputCls={inputCls} required={required} />
      )}

      {stateMode === "text" ? (
        <TextField label="State" value={values.state} onChange={setState} inputCls={inputCls} required={required} placeholder="Type your state or province"
          note={states.failed ? "Couldn't load the list of states. Type it instead." : undefined} />
      ) : (
        <SearchSelect label="State" placeholder={stateMode === "locked" ? "Select country first" : "Select state"} value={values.state} options={states.list ?? []}
          loading={stateMode === "loading"} disabled={stateMode === "locked"} onChange={setState} emptyText="No state matches" inputCls={inputCls} required={required} />
      )}

      {cityMode === "text" ? (
        <TextField label="City" value={values.city} onChange={setCity} inputCls={inputCls} required={required} placeholder="Type your city"
          note={cities.failed ? "Couldn't load the list of cities. Type it instead." : undefined} />
      ) : (
        <SearchSelect label="City" placeholder={cityMode === "locked" ? "Select state first" : "Select city"} value={values.city} options={cities.list ?? []}
          loading={cityMode === "loading"} disabled={cityMode === "locked"} onChange={setCity} emptyText="No city matches" inputCls={inputCls} required={required} />
      )}
    </>
  )
}

function TextField({ label, value, onChange, inputCls, required, placeholder, note }: {
  label: string; value: string; onChange: (v: string) => void; inputCls: string; required: boolean; placeholder: string; note?: string
}) {
  return (
    <label className="block text-[13px] font-semibold text-ink">
      {label}{required && <RequiredMark />}
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={100} className={inputCls} />
      {note && <span className="mt-1 block text-xs font-normal text-amber-700">{note}</span>}
    </label>
  )
}
