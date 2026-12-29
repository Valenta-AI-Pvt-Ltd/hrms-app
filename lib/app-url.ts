import "server-only"

export const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "").replace(/\/+$/, "")
/** A full link to a page of the app, or nothing when the app does not know its own address. */
export const pageUrl = (path: string) => (appUrl() ? `${appUrl()}${path}` : "")
