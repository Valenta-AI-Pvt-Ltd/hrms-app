"use client"

import { useState, useTransition } from "react"
import type { GeofenceMode } from "@/lib/geofence"
import { checkIn, checkOut, type AttendanceResult } from "@/server/actions/attendance"

type Position = { lat: number; lng: number; accuracy: number }
type Step = "idle" | "locating" | "saving"

const FAILED = "Could not reach the server. Check your connection and try again."

/** The browser's position, or null when it is refused, unavailable or too slow. Never throws. */
function currentPosition(): Promise<Position | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null)
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    )
  })
}

/**
 * Check-in and check-out with the person's location. With the rule off, the location is not asked for.
 * When the server needs a reason (outside the office area, or no location), `askReason` turns on; the
 * form then sends it with `sendReason`, using the position already taken.
 */
export function useCheckIn(orgSlug: string, geofence: GeofenceMode, onDone?: () => void) {
  const [pending, start] = useTransition()
  const [step, setStep] = useState<Step>("idle")
  const [message, setMessage] = useState<string | null>(null)
  const [askReason, setAskReason] = useState(false)
  const [taken, setTaken] = useState<Position | null>(null)

  const locate = async () => {
    if (geofence === "off") return null
    setStep("locating")
    return currentPosition()
  }

  const finish = (r: AttendanceResult) => {
    setStep("idle")
    if (r.ok) {
      setMessage(null)
      setAskReason(false)
      onDone?.()
      return
    }
    setMessage(r.message ?? "Something went wrong")
    if (r.needReason) setAskReason(true)
  }

  const send = (fn: () => Promise<AttendanceResult>) =>
    start(async () => {
      setMessage(null)
      finish(await fn().catch((): AttendanceResult => ({ ok: false, message: FAILED })))
    })

  return {
    pending: pending || step !== "idle",
    step,
    message,
    askReason,
    cancelReason: () => { setAskReason(false); setMessage(null) },
    // "auto": the server picks office or home from approved requests; the position is only kept for the office
    checkIn: (mode: "office" | "wfh" | "auto") =>
      send(async () => {
        setAskReason(false)
        const pos = mode === "wfh" ? null : await locate() // working from home: the location is not asked for
        setTaken(pos)
        setStep("saving")
        return checkIn(orgSlug, mode, pos)
      }),
    sendReason: (reason: string) =>
      send(async () => {
        setStep("saving")
        return checkIn(orgSlug, "office", taken, reason)
      }),
    checkOut: (note = "", wfh = false) =>
      send(async () => {
        const pos = wfh ? null : await locate()
        setStep("saving")
        return checkOut(orgSlug, note, pos)
      }),
  }
}
