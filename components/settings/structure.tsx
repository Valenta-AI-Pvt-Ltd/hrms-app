"use client"

import { RequiredMark } from "@/components/ui/required-mark"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  createDepartment, updateDepartment, deleteDepartment,
} from "@/server/actions/departments"
import {
  createLocation, updateLocation, deleteLocation, saveGeofenceMode,
} from "@/server/actions/locations"
import type { StructureResult } from "@/lib/org-structure"
import { INDIA_STATES, isIndia } from "@/lib/india-states"
import { DEFAULT_RADIUS_M, GEOFENCE_MODE_TEXT, GEOFENCE_MODES, MAX_RADIUS_M, MIN_RADIUS_M, type GeofenceMode } from "@/lib/geofence"

export type DeptRow = { id: string; name: string; code: string; people: number; children: number; postings: number }
export type LocRow = { id: string; name: string; city: string; country: string; state: string | null; timezone: string; latitude: number | null; longitude: number | null; radiusM: number; people: number; holidays: number }

type LocValues = { name: string; city: string; country: string; state: string; timezone: string; latitude: string; longitude: string; radiusM: string }
const locValues = (l: LocRow): LocValues => ({
  name: l.name, city: l.city, country: l.country, state: l.state ?? "", timezone: l.timezone,
  latitude: l.latitude === null ? "" : String(l.latitude), longitude: l.longitude === null ? "" : String(l.longitude), radiusM: String(l.radiusM),
})

const input = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-ink"
const primary = "h-9 rounded-lg bg-brand px-3 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
const link = "text-xs font-medium underline disabled:opacity-50"

function Banner({ r }: { r: StructureResult | null }) {
  if (!r) return null
  return (
    <div
      role={r.ok ? "status" : "alert"}
      className={`rounded-lg border p-3 text-sm ${r.ok ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-700"}`}
    >
      {r.message}
    </div>
  )
}

function DeptForm({
  initial, submitLabel, pending, onSubmit, onCancel,
}: {
  initial: { name: string; code: string }
  submitLabel: string
  pending: boolean
  onSubmit: (v: { name: string; code: string }) => void
  onCancel: () => void
}) {
  const [f, setF] = useState(initial)
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSubmit(f) }}
      className="grid gap-3 rounded-lg border border-line bg-page p-4 sm:grid-cols-2"
    >
      <label className="text-xs text-muted">
        Name<RequiredMark />
        <input required maxLength={80} className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </label>
      <label className="text-xs text-muted">
        Code (empty = made from the name)
        <input maxLength={10} className={input} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={primary}>{pending ? "Saving..." : submitLabel}</button>
        <button type="button" onClick={onCancel} className="px-3 text-sm text-muted">Cancel</button>
      </div>
    </form>
  )
}

function LocForm({
  initial, submitLabel, pending, onSubmit, onCancel,
}: {
  initial: LocValues
  submitLabel: string
  pending: boolean
  onSubmit: (v: LocValues) => void
  onCancel: () => void
}) {
  const [f, setF] = useState(initial)
  const [locating, setLocating] = useState("")
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  // Fill the position from this device: the quickest way when HR is at the office
  function fillFromDevice() {
    if (!navigator.geolocation) return setLocating("This browser cannot share its location")
    setLocating("Getting your location…")
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setF((cur) => ({ ...cur, latitude: p.coords.latitude.toFixed(6), longitude: p.coords.longitude.toFixed(6) }))
        setLocating(`Filled from this device (accurate to about ${Math.round(p.coords.accuracy)} m)`)
      },
      () => setLocating("Location is blocked or unavailable. Allow it in the browser, or type the numbers."),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSubmit(f) }}
      className="grid gap-3 rounded-lg border border-line bg-page p-4 sm:grid-cols-2"
    >
      <p className="text-xs text-muted sm:col-span-2">Fields marked <span className="text-red-600">*</span> are required.</p>
      <label className="text-xs text-muted">Name<RequiredMark /><input required maxLength={80} className={input} value={f.name} onChange={set("name")} /></label>
      <label className="text-xs text-muted">City<RequiredMark /><input required maxLength={80} className={input} value={f.city} onChange={set("city")} /></label>
      <label className="text-xs text-muted">Country<RequiredMark /><input required maxLength={60} className={input} value={f.country} onChange={set("country")} /></label>
      <label className="text-xs text-muted">Time zone<RequiredMark /><input required className={input} value={f.timezone} onChange={set("timezone")} placeholder="Asia/Kolkata" /></label>
      {isIndia(f.country) && (
        <label className="text-xs text-muted sm:col-span-2">
          State (needed for payroll)
          <select className={input} value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}>
            <option value="">Not chosen</option>
            {Object.entries(INDIA_STATES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
      )}
      <fieldset className="grid gap-3 border-t border-line pt-3 sm:col-span-2 sm:grid-cols-3">
        <legend className="pt-3 text-xs font-semibold text-ink">Office on the map (for check-in by location)</legend>
        <p className="text-xs text-muted sm:col-span-3">Leave latitude and longitude blank to not check location for this office. You can copy them from Google Maps (right-click the office).</p>
        <label className="text-xs text-muted">Latitude<input inputMode="decimal" className={input} value={f.latitude} onChange={set("latitude")} placeholder="28.459500" /></label>
        <label className="text-xs text-muted">Longitude<input inputMode="decimal" className={input} value={f.longitude} onChange={set("longitude")} placeholder="77.026600" /></label>
        <label className="text-xs text-muted">Office area (metres)<input type="number" min={MIN_RADIUS_M} max={MAX_RADIUS_M} step={1} className={input} value={f.radiusM} onChange={set("radiusM")} /></label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <button type="button" onClick={fillFromDevice} className="h-9 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-ink hover:bg-page">Use my current location</button>
          {locating && <span role="status" className="text-xs text-muted">{locating}</span>}
        </div>
      </fieldset>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={primary}>{pending ? "Saving..." : submitLabel}</button>
        <button type="button" onClick={onCancel} className="px-3 text-sm text-muted">Cancel</button>
      </div>
    </form>
  )
}

export function Structure({
  orgSlug, departments, locations, geofence,
}: {
  orgSlug: string
  departments: DeptRow[]
  locations: LocRow[]
  geofence: GeofenceMode
}) {
  const router = useRouter()
  const [editing, setEditing] = useState<string | null>(null) // "d:<id>", "l:<id>", "d:new", "l:new"
  const [result, setResult] = useState<StructureResult | null>(null)
  const [pending, start] = useTransition()

  function run(fn: () => Promise<StructureResult>) {
    start(async () => {
      const r = await fn()
      setResult(r)
      if (r.ok) {
        setEditing(null)
        router.refresh()
      }
    })
  }

  return (
    <div className="space-y-6">
      <Banner r={result} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Departments</h2>
        <div className="rounded-2xl border border-line bg-white">
          <ul className="divide-y divide-line">
            {departments.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No departments yet.</li>}
            {departments.map((d) => {
              const used = d.people + d.children + d.postings
              return (
                <li key={d.id} className="px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-medium text-ink">{d.name}</span>{" "}
                      <span className="text-xs text-muted">{d.code}</span>
                      <p className="text-xs text-muted">
                        {d.people} {d.people === 1 ? "person" : "people"}
                        {d.children > 0 ? `, ${d.children} sub-department${d.children === 1 ? "" : "s"}` : ""}
                        {d.postings > 0 ? `, ${d.postings} job posting${d.postings === 1 ? "" : "s"}` : ""}
                      </p>
                    </div>
                    <div className="flex gap-3">
                      <button type="button" className={link} onClick={() => { setEditing(`d:${d.id}`); setResult(null) }}>Rename</button>
                      <button
                        type="button"
                        className={link}
                        disabled={pending || used > 0}
                        title={used > 0 ? "Move the people and items out first" : undefined}
                        onClick={() => { if (confirm(`Delete ${d.name}?`)) run(() => deleteDepartment(orgSlug, d.id)) }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  {editing === `d:${d.id}` && (
                    <div className="mt-3">
                      <DeptForm
                        initial={{ name: d.name, code: d.code }}
                        submitLabel="Save"
                        pending={pending}
                        onCancel={() => setEditing(null)}
                        onSubmit={(v) => run(() => updateDepartment(orgSlug, d.id, v))}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
        {editing === "d:new" ? (
          <DeptForm
            initial={{ name: "", code: "" }}
            submitLabel="Add department"
            pending={pending}
            onCancel={() => setEditing(null)}
            onSubmit={(v) => run(() => createDepartment(orgSlug, v))}
          />
        ) : (
          <button type="button" className={primary} onClick={() => { setEditing("d:new"); setResult(null) }}>Add department</button>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">Locations</h2>
        <div className="rounded-2xl border border-line bg-white">
          <ul className="divide-y divide-line">
            {locations.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No locations yet.</li>}
            {locations.map((l) => {
              const used = l.people + l.holidays
              return (
                <li key={l.id} className="px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-medium text-ink">{l.name}</span>{" "}
                      <span className="text-xs text-muted">{l.city}, {l.state ? `${INDIA_STATES[l.state] ?? l.state}, ` : ""}{l.country} · {l.timezone}</span>
                      <p className="text-xs text-muted">
                        {l.latitude !== null && l.longitude !== null
                          ? `On the map · ${l.latitude.toFixed(5)}, ${l.longitude.toFixed(5)} · area ${l.radiusM} m`
                          : "Not on the map: location is not checked for this office"}
                      </p>
                      <p className="text-xs text-muted">
                        {l.people} {l.people === 1 ? "person" : "people"}
                        {l.holidays > 0 ? `, ${l.holidays} holiday${l.holidays === 1 ? "" : "s"}` : ""}
                      </p>
                    </div>
                    <div className="flex gap-3">
                      <button type="button" className={link} onClick={() => { setEditing(`l:${l.id}`); setResult(null) }}>Edit</button>
                      <button
                        type="button"
                        className={link}
                        disabled={pending || used > 0}
                        title={used > 0 ? "Move the people and holidays out first" : undefined}
                        onClick={() => { if (confirm(`Delete ${l.name}?`)) run(() => deleteLocation(orgSlug, l.id)) }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  {editing === `l:${l.id}` && (
                    <div className="mt-3">
                      <LocForm
                        initial={locValues(l)}
                        submitLabel="Save"
                        pending={pending}
                        onCancel={() => setEditing(null)}
                        onSubmit={(v) => run(() => updateLocation(orgSlug, l.id, v))}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
        {editing === "l:new" ? (
          <LocForm
            initial={{ name: "", city: "", country: "India", state: "", timezone: "Asia/Kolkata", latitude: "", longitude: "", radiusM: String(DEFAULT_RADIUS_M) }}
            submitLabel="Add location"
            pending={pending}
            onCancel={() => setEditing(null)}
            onSubmit={(v) => run(() => createLocation(orgSlug, v))}
          />
        ) : (
          <button type="button" className={primary} onClick={() => { setEditing("l:new"); setResult(null) }}>Add location</button>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Check-in by location</h2>
          <p className="text-sm text-muted">When someone checks in at the office, their location is compared with their office on the map. People with no office are compared with the nearest office on the map; people whose office is not on the map are not checked. Work from home is never blocked, and its location is not asked for.</p>
        </div>
        <fieldset className="space-y-2 rounded-2xl border border-line bg-white p-4" disabled={pending}>
          <legend className="sr-only">Check-in location rule</legend>
          {GEOFENCE_MODES.map((m) => (
            <label key={m} className="flex cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-page">
              <input type="radio" name="geofence" value={m} defaultChecked={m === geofence} onChange={() => run(() => saveGeofenceMode(orgSlug, m))} className="mt-1" />
              <span>
                <span className="block text-sm font-medium text-ink">{GEOFENCE_MODE_TEXT[m].label}</span>
                <span className="block text-xs text-muted">{GEOFENCE_MODE_TEXT[m].hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </section>
    </div>
  )
}