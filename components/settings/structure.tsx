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
import { Building, Check, Globe2, MapPin, MapPinOff, Network, Pencil, Plus, ShieldAlert, ShieldCheck, Trash2, type LucideIcon } from "lucide-react"
import { fieldCls, mainBtn, plainBtn } from "@/components/it-assets/panel"
import { cn } from "@/lib/utils"
import { DEFAULT_RADIUS_M, GEOFENCE_MODE_TEXT, GEOFENCE_MODES, MAX_RADIUS_M, MIN_RADIUS_M, type GeofenceMode } from "@/lib/geofence"

export type DeptRow = { id: string; name: string; code: string; people: number; children: number; postings: number }
export type LocRow = { id: string; name: string; city: string; country: string; timezone: string; latitude: number | null; longitude: number | null; radiusM: number; people: number; holidays: number }

type LocValues = { name: string; city: string; country: string; timezone: string; latitude: string; longitude: string; radiusM: string }
const locValues = (l: LocRow): LocValues => ({
  name: l.name, city: l.city, country: l.country, timezone: l.timezone,
  latitude: l.latitude === null ? "" : String(l.latitude), longitude: l.longitude === null ? "" : String(l.longitude), radiusM: String(l.radiusM),
})

const input = fieldCls
const primary = mainBtn
const iconBtn = "grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-page hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent"
const MODE_ICON: Record<GeofenceMode, LucideIcon> = { off: Globe2, flag: ShieldAlert, restrict: ShieldCheck }

/** A card with an icon, a title, how many there are, and an Add button. */
function Card({ icon: Icon, title, count, text, onAdd, addLabel, children }: { icon: LucideIcon; title: string; count: number; text: string; onAdd: () => void; addLabel: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Icon className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">{title}<span className="rounded-full bg-page px-2 py-0.5 text-xs font-semibold text-muted">{count}</span></h2>
          <p className="mt-0.5 text-sm text-muted">{text}</p>
        </div>
        <button type="button" onClick={onAdd} className={mainBtn}><Plus aria-hidden /> {addLabel}</button>
      </div>
      {children}
    </section>
  )
}

function Banner({ r }: { r: StructureResult | null }) {
  if (!r) return null
  return (
    <div
      role={r.ok ? "status" : "alert"}
      className={`rounded-xl border px-4 py-3 text-sm ${r.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}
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
        <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>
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
      <fieldset className="grid gap-3 border-t border-line pt-3 sm:col-span-2 sm:grid-cols-3">
        <legend className="pt-3 text-xs font-semibold text-ink">Office on the map (for check-in by location)</legend>
        <p className="text-xs text-muted sm:col-span-3">Leave latitude and longitude blank to not check location for this office. You can copy them from Google Maps (right-click the office).</p>
        <label className="text-xs text-muted">Latitude<input inputMode="decimal" className={input} value={f.latitude} onChange={set("latitude")} placeholder="28.459500" /></label>
        <label className="text-xs text-muted">Longitude<input inputMode="decimal" className={input} value={f.longitude} onChange={set("longitude")} placeholder="77.026600" /></label>
        <label className="text-xs text-muted">Office area (metres)<input type="number" min={MIN_RADIUS_M} max={MAX_RADIUS_M} step={1} className={input} value={f.radiusM} onChange={set("radiusM")} /></label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <button type="button" onClick={fillFromDevice} className={plainBtn}><MapPin aria-hidden /> Use my current location</button>
          {locating && <span role="status" className="text-xs text-muted">{locating}</span>}
        </div>
      </fieldset>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={primary}>{pending ? "Saving..." : submitLabel}</button>
        <button type="button" onClick={onCancel} className={plainBtn}>Cancel</button>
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
  const [mode, setMode] = useState<GeofenceMode>(geofence)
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

  const add = (what: "d:new" | "l:new") => { setEditing(what); setResult(null) }
  const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`

  return (
    <div className="space-y-5">
      <Banner r={result} />

      <Card icon={Network} title="Departments" count={departments.length} text="The teams people belong to." onAdd={() => add("d:new")} addLabel="Add department">
        {editing === "d:new" && (
          <div className="border-b border-line p-4">
            <DeptForm initial={{ name: "", code: "" }} submitLabel="Add department" pending={pending} onCancel={() => setEditing(null)} onSubmit={(v) => run(() => createDepartment(orgSlug, v))} />
          </div>
        )}
        <ul className="divide-y divide-line">
          {departments.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">No departments yet.</li>}
          {departments.map((d) => {
            const used = d.people + d.children + d.postings
            return (
              <li key={d.id} className="px-4 py-3 sm:px-5">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-page text-[11px] font-bold tracking-wide text-muted">{d.code.slice(0, 4)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink"><span className="truncate">{d.name}</span><span className="shrink-0 rounded-md bg-page px-1.5 py-0.5 text-[10px] font-semibold text-muted">{d.code}</span></p>
                    <p className="text-xs text-muted">
                      {plural(d.people, "person", "people")}
                      {d.children > 0 ? ` · ${plural(d.children, "sub-department")}` : ""}
                      {d.postings > 0 ? ` · ${plural(d.postings, "job posting")}` : ""}
                    </p>
                  </div>
                  <button type="button" className={iconBtn} aria-label={`Rename ${d.name}`} title="Rename" onClick={() => { setEditing(`d:${d.id}`); setResult(null) }}><Pencil className="h-4 w-4" aria-hidden /></button>
                  <button
                    type="button"
                    className={cn(iconBtn, "hover:bg-red-50 hover:text-red-700")}
                    aria-label={`Delete ${d.name}`}
                    disabled={pending || used > 0}
                    title={used > 0 ? "Move the people and items out first" : "Delete"}
                    onClick={() => { if (confirm(`Delete ${d.name}?`)) run(() => deleteDepartment(orgSlug, d.id)) }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                {editing === `d:${d.id}` && (
                  <div className="mt-3">
                    <DeptForm initial={{ name: d.name, code: d.code }} submitLabel="Save" pending={pending} onCancel={() => setEditing(null)} onSubmit={(v) => run(() => updateDepartment(orgSlug, d.id, v))} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </Card>

      <Card icon={Building} title="Locations" count={locations.length} text="The offices people work from, and where each one is on the map." onAdd={() => add("l:new")} addLabel="Add location">
        {editing === "l:new" && (
          <div className="border-b border-line p-4">
            <LocForm
              initial={{ name: "", city: "", country: "India", timezone: "Asia/Kolkata", latitude: "", longitude: "", radiusM: String(DEFAULT_RADIUS_M) }}
              submitLabel="Add location"
              pending={pending}
              onCancel={() => setEditing(null)}
              onSubmit={(v) => run(() => createLocation(orgSlug, v))}
            />
          </div>
        )}
        <ul className="divide-y divide-line">
          {locations.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">No locations yet.</li>}
          {locations.map((l) => {
            const used = l.people + l.holidays
            const mapped = l.latitude !== null && l.longitude !== null
            return (
              <li key={l.id} className="px-4 py-3 sm:px-5">
                <div className="flex items-start gap-3">
                  <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", mapped ? "bg-emerald-50 text-emerald-700" : "bg-page text-muted")}>{mapped ? <MapPin className="h-4 w-4" aria-hidden /> : <MapPinOff className="h-4 w-4" aria-hidden />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{l.name}</p>
                    <p className="truncate text-xs text-muted">{l.city}, {l.country} · {l.timezone}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      {mapped
                        ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800" title={`${l.latitude!.toFixed(5)}, ${l.longitude!.toFixed(5)}`}>On the map · {l.radiusM} m area</span>
                        : <span className="rounded-full bg-page px-2 py-0.5 font-semibold text-muted">Not on the map: location not checked</span>}
                      <span className="rounded-full bg-page px-2 py-0.5 font-medium text-muted">{plural(l.people, "person", "people")}</span>
                      {l.holidays > 0 && <span className="rounded-full bg-page px-2 py-0.5 font-medium text-muted">{plural(l.holidays, "holiday")}</span>}
                    </p>
                  </div>
                  <button type="button" className={iconBtn} aria-label={`Edit ${l.name}`} title="Edit" onClick={() => { setEditing(`l:${l.id}`); setResult(null) }}><Pencil className="h-4 w-4" aria-hidden /></button>
                  <button
                    type="button"
                    className={cn(iconBtn, "hover:bg-red-50 hover:text-red-700")}
                    aria-label={`Delete ${l.name}`}
                    disabled={pending || used > 0}
                    title={used > 0 ? "Move the people and holidays out first" : "Delete"}
                    onClick={() => { if (confirm(`Delete ${l.name}?`)) run(() => deleteLocation(orgSlug, l.id)) }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                {editing === `l:${l.id}` && (
                  <div className="mt-3">
                    <LocForm initial={locValues(l)} submitLabel="Save" pending={pending} onCancel={() => setEditing(null)} onSubmit={(v) => run(() => updateLocation(orgSlug, l.id, v))} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </Card>

      <section className="rounded-2xl border border-line bg-white p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><MapPin className="h-5 w-5" aria-hidden /></span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink">Check-in by location</h2>
            <p className="mt-0.5 text-sm text-muted">When someone checks in at the office, their location is compared with their office on the map. People with no office are compared with the nearest office on the map; people whose office is not on the map are not checked. Work from home is never blocked, and its location is not asked for.</p>
          </div>
        </div>
        <fieldset className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3" disabled={pending}>
          <legend className="sr-only">Check-in location rule</legend>
          {GEOFENCE_MODES.map((m) => {
            const on = mode === m
            const Icon = MODE_ICON[m]
            return (
              <label key={m} className={cn("relative flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition-colors", on ? "border-brand bg-brand/[0.04] ring-1 ring-brand" : "border-line hover:border-gray-300 hover:bg-page")}>
                <input type="radio" name="geofence" value={m} checked={on} onChange={() => {
                  const was = mode
                  setMode(m)
                  run(async () => { const r = await saveGeofenceMode(orgSlug, m); if (!r.ok) setMode(was); return r })
                }} className="peer sr-only" />
                <span className={cn("grid h-9 w-9 place-items-center rounded-lg", on ? "bg-brand text-white" : "bg-page text-muted")}><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
                <span className="pr-6 text-sm font-semibold text-ink">{GEOFENCE_MODE_TEXT[m].label}</span>
                <span className="text-xs leading-relaxed text-muted">{GEOFENCE_MODE_TEXT[m].hint}</span>
                <span aria-hidden className={cn("absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full border", on ? "border-brand bg-brand text-white" : "border-gray-300 bg-white")}>{on && <Check className="h-3 w-3" strokeWidth={3} />}</span>
                <span aria-hidden className="pointer-events-none absolute inset-0 rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 peer-focus-visible:ring-offset-2" />
              </label>
            )
          })}
        </fieldset>
      </section>
    </div>
  )
}
