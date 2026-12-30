/*
 * Auth.js renews the session cookie on every request that passes the proxy, from the cookie the request came
 * with. When a sign-in, a sign-out or a sandbox switch happens at the same moment, that puts the old person
 * back: on the same response, or on one for page data that was still loading. So the cookie is renewed only
 * when a whole page loads, and left alone on actions, page data and API calls.
 */

const isPageLoad = (req: { method: string; headers: Headers }) => req.method === "GET" && (req.headers.get("accept") ?? "").includes("text/html")
// With a value. An empty one ends the session, which must still reach the browser
const RENEWED = /^(?:__Secure-|__Host-)?authjs\.session-token(?:\.\d+)?=[^;]/

export function keepNewestSession(req: { method: string; headers: Headers }, res: Response): Response {
  if (isPageLoad(req)) return res
  const all = res.headers.getSetCookie()
  if (!all.some((c) => RENEWED.test(c))) return res
  res.headers.delete("set-cookie")
  for (const c of all) if (!RENEWED.test(c)) res.headers.append("set-cookie", c)
  return res
}
