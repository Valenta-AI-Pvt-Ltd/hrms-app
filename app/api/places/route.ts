import { NextResponse } from "next/server"
import { allowCall, clientIp } from "@/lib/rate-limit"
import { cityList, countryList, isPlaceCode, stateList } from "@/server/places"

export const runtime = "nodejs"

// Countries, states and cities for the address dropdowns. Public, because candidates fill the onboarding
// form without an account; it only serves the public place list.
//   /api/places                      -> countries
//   /api/places?country=IN           -> states of India
//   /api/places?country=IN&state=MH  -> cities of Maharashtra
export async function GET(req: Request) {
  if (!allowCall(`places:${await clientIp()}`, 300, 60_000)) return NextResponse.json({ error: "Too many requests" }, { status: 429 })

  const q = new URL(req.url).searchParams
  const country = q.get("country") ?? ""
  const state = q.get("state") ?? ""
  if ((country && !isPlaceCode(country)) || (state && !isPlaceCode(state)) || (state && !country))
    return NextResponse.json({ error: "Unknown place" }, { status: 400 })

  try {
    const places = state ? await cityList(country, state) : country ? await stateList(country) : await countryList()
    // The list only changes with a package update, so browsers and proxies may keep it for a day. An empty
    // list is kept only briefly, in case it came from a data read that failed.
    const cache = places.length ? "public, max-age=86400, stale-while-revalidate=604800" : "public, max-age=300"
    return NextResponse.json({ places }, { headers: { "Cache-Control": cache } })
  } catch {
    return NextResponse.json({ error: "Could not load the list" }, { status: 500 })
  }
}
