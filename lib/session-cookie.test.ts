import { describe, expect, it } from "vitest"
import { keepNewestSession } from "./session-cookie"

const res = (...cookies: string[]) => { const h = new Headers(); cookies.forEach((c) => h.append("set-cookie", c)); return new Response(null, { headers: h }) }
const req = (method: string, accept: string) => ({ method, headers: new Headers({ accept }) })
const old = "authjs.session-token=abc; Path=/; HttpOnly"

describe("keepNewestSession", () => {
  it("does not put an old session back on actions, page data and API calls", () => {
    for (const r of [req("POST", "text/x-component"), req("POST", "text/html"), req("GET", "*/*"), req("GET", "application/json")])
      expect(keepNewestSession(r, res(old, "other=1; Path=/")).headers.getSetCookie()).toEqual(["other=1; Path=/"])
  })
  it("covers secure and split cookies", () => {
    expect(keepNewestSession(req("POST", "*/*"), res("__Secure-authjs.session-token.0=a", "__Secure-authjs.session-token.1=b")).headers.getSetCookie()).toEqual([])
  })
  it("still renews the session when a page loads", () => {
    expect(keepNewestSession(req("GET", "text/html,application/xhtml+xml"), res(old)).headers.getSetCookie()).toEqual([old])
  })
  it("still ends a session", () => {
    const end = "authjs.session-token=; Max-Age=0; Path=/"
    expect(keepNewestSession(req("POST", "*/*"), res(end)).headers.getSetCookie()).toEqual([end])
  })
})
