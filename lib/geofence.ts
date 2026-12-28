// Check-in by location (geo-fencing): is the person inside an office's area? Pure rules, no database
// access, so the server action, the forms and the tests share them.

/** What happens when someone checks in at the office from outside its area. */
export const GEOFENCE_MODES = ["off", "flag", "restrict"] as const
export type GeofenceMode = (typeof GEOFENCE_MODES)[number]

export const GEOFENCE_MODE_TEXT: Record<GeofenceMode, { label: string; hint: string }> = {
  off: { label: "Off", hint: "Check-in works from anywhere. The location is not asked for." },
  flag: { label: "Allow with a reason", hint: "Outside the office area, people give a reason and the day is marked as outside for HR and their manager." },
  restrict: { label: "Only inside the office area", hint: "Check-in at the office is refused outside its area. Work from home is still allowed. The location comes from the person's browser and can be faked, so treat this as a deterrent, not proof." },
}

export const MIN_RADIUS_M = 50
export const MAX_RADIUS_M = 5000
export const DEFAULT_RADIUS_M = 200
/** A device's reported accuracy counts in the person's favour, but only up to this much. */
export const MAX_ACCURACY_ALLOWANCE_M = 100
export const MAX_REASON = 200

export type GeoPoint = { lat: number; lng: number; accuracy: number | null }
export type Office = { id: string; name: string; latitude: number | null; longitude: number | null; radiusM: number }

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

/** Reads a position sent by the browser. Anything out of range or missing gives null. */
export function readPoint(raw: unknown): GeoPoint | null {
  if (typeof raw !== "object" || raw === null) return null
  const r = raw as Record<string, unknown>
  if (!isNum(r.lat) || !isNum(r.lng)) return null
  if (r.lat < -90 || r.lat > 90 || r.lng < -180 || r.lng > 180) return null
  const accuracy = isNum(r.accuracy) && r.accuracy >= 0 && r.accuracy < 1_000_000 ? r.accuracy : null
  return { lat: r.lat, lng: r.lng, accuracy }
}

/** Distance in metres between two points on the earth (haversine). */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371008.8
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

const placed = (o: Office): o is Office & { latitude: number; longitude: number } => isNum(o.latitude) && isNum(o.longitude)

/**
 * The offices a person is checked against: their own office when it is on the map, and every office on
 * the map only when they have no office at all. Someone whose office is not on the map has no fence
 * (empty), so they are never compared with a different office.
 */
export function officesFor(all: Office[], ownId: string | null): Office[] {
  const onMap = all.filter(placed)
  if (!ownId) return onMap
  const own = onMap.find((o) => o.id === ownId)
  return own ? [own] : []
}

export type Fence = { office: string; distance: number; inside: boolean }

/** The nearest office and whether the point is inside its area. Null when there are no offices to compare with. */
export function fenceOf(point: GeoPoint, offices: Office[]): Fence | null {
  let best: Fence | null = null
  for (const o of offices.filter(placed)) {
    const d = distanceM(point, { lat: o.latitude, lng: o.longitude })
    const allowance = Math.min(point.accuracy ?? 0, MAX_ACCURACY_ALLOWANCE_M)
    const fence = { office: o.name, distance: Math.round(d), inside: d - allowance <= o.radiusM }
    // An office you are inside always wins over a nearer one you are not (areas of different sizes)
    if (!best || (fence.inside && !best.inside) || (fence.inside === best.inside && fence.distance < best.distance)) best = fence
  }
  return best
}

/** "45 m" or "3.2 km". */
export function distanceText(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`
}

export type CheckInDecision =
  | { ok: true; fence: Fence | null; reason: string | null }
  | { ok: false; needReason?: boolean; message: string }

/**
 * May this check-in go ahead? Work from home is never fenced. At the office, the rule only applies
 * when there is an office on the map to compare with.
 */
export function decideCheckIn(input: {
  mode: GeofenceMode
  workMode: "office" | "wfh"
  point: GeoPoint | null
  offices: Office[]
  reason: string
}): CheckInDecision {
  const reason = input.reason.trim()
  if (reason.length > MAX_REASON) return { ok: false, message: `The reason can be up to ${MAX_REASON} characters` }
  const fence = input.point ? fenceOf(input.point, input.offices) : null
  if (input.mode === "off" || input.workMode === "wfh" || !input.offices.some(placed)) return { ok: true, fence, reason: null }

  if (!input.point) {
    if (input.mode === "restrict") return { ok: false, message: "Allow location access in your browser to check in at the office, or choose Work from home." }
    if (!reason) return { ok: false, needReason: true, message: "Your location is not available. Give a reason to check in without it." }
    return { ok: true, fence: null, reason }
  }
  if (fence!.inside) return { ok: true, fence, reason: null }

  const away = `You are ${distanceText(fence!.distance)} from ${fence!.office}.`
  if (input.mode === "restrict") return { ok: false, message: `${away} Check in from inside the office area, or choose Work from home.` }
  if (!reason) return { ok: false, needReason: true, message: `${away} Give a reason to check in from here.` }
  return { ok: true, fence, reason }
}
