"use client"

import { createContext, useContext, useMemo } from "react"
import { DEFAULT_DATE_FORMAT, makeDisplay, type Display, type DisplaySettings } from "@/lib/display"

const usual = { timeZone: "Asia/Kolkata", companyTimeZone: "Asia/Kolkata", dateFormat: DEFAULT_DATE_FORMAT }
const DisplayContext = createContext<Display>(makeDisplay(usual))

/** Gives browser components the time zone and date format of the signed-in person. */
export function DisplayProvider({ timeZone, companyTimeZone, dateFormat, children }: DisplaySettings & { children: React.ReactNode }) {
  const value = useMemo(() => makeDisplay({ timeZone, companyTimeZone, dateFormat }), [timeZone, companyTimeZone, dateFormat])
  return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>
}

export const useDisplay = () => useContext(DisplayContext)
