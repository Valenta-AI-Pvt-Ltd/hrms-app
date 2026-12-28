import { MapPin } from "lucide-react"
import type { Spot } from "@/lib/attendance"
import { distanceText } from "@/lib/geofence"
import { cn } from "@/lib/utils"

/** "In office · Gurugram HQ", "3.2 km from Gurugram HQ" or "Location recorded", with a map link. */
export function spotText(s: Spot): string {
  if (s.inside === true) return `In office${s.office ? ` · ${s.office}` : ""}`
  if (s.inside === false && s.distance !== null) return `${distanceText(s.distance)} from ${s.office ?? "the office"}`
  return s.position ? "Location recorded" : "No location"
}

const mapUrl = (p: { lat: number; lng: number }) => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`

/** One place, as a small coloured label. `dark` is for the dark Today panel. */
export function SpotLabel({ spot, label, dark = false }: { spot: Spot; label?: string; dark?: boolean }) {
  const tone = spot.inside === true
    ? dark ? "text-emerald-300" : "text-emerald-700"
    : spot.inside === false || !spot.position
      ? dark ? "text-amber-300" : "text-amber-700"
      : dark ? "text-white/70" : "text-muted"
  const text = `${label ? `${label}: ` : ""}${spotText(spot)}`
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1 text-xs", tone)}>
      <MapPin className="h-3.5 w-3.5 flex-shrink-0" aria-hidden />
      {spot.position ? (
        <a href={mapUrl(spot.position)} target="_blank" rel="noopener noreferrer" className="truncate underline-offset-2 hover:underline" title="Open on the map">
          {text}
        </a>
      ) : (
        <span className="truncate">{text}</span>
      )}
    </span>
  )
}
