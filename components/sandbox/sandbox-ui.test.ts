import { createElement as h } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { ShownChange } from "@/lib/sandbox"

// The first render of the screens. Clicking through them needs a browser, which this test setup does not have.
vi.mock("@/server/actions/sandbox", () => new Proxy({}, { get: (_t, k) => (k === "then" ? undefined : async () => ({ ok: true })), has: () => true }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }))
vi.mock("@/components/display-provider", () => ({ useDisplay: () => ({ dateTime: () => "1 Jan 2026, 9:00 AM" }) }))

const { SandboxChanges, Checks } = await import("./changes")
const { SandboxDashboard } = await import("./dashboard")
const { Deployments } = await import("./history")
const { SandboxBanner } = await import("./banner")

const change = (o: Partial<ShownChange> = {}): ShownChange => ({ key: "leaveType:1", rev: "r", type: "leaveType", typeLabel: "Leave type", module: "Leave", name: "Casual Leave", kind: "MODIFIED", fields: [{ label: "Days a year", production: "12", sandbox: "15" }], conflict: null, needs: [], changesAllowance: true, by: "Hema", at: "2026-01-01", ...o })
type ChangesData = Parameters<typeof SandboxChanges>[0]["data"]
const changes = (o: Partial<ChangesData>, canPublish = true) => renderToStaticMarkup(h(SandboxChanges, { orgSlug: "demo", canPublish, data: { sandboxId: "s", name: "Test", changes: [], productionOnly: [], unchanged: [], checks: null, validatedAt: null, ...o } }))
type Data = Parameters<typeof SandboxDashboard>[0]["data"]
const open = { id: "s", name: "Policy 2027", description: null, status: "ACTIVE", version: "1.0", by: "Sameer", createdAt: "2026-01-01", copiedAt: "2026-01-01", modifiedAt: null, publishedAt: null, validatedAt: null, validatedNow: false, errors: 0, warnings: 0, testing: false, pending: 2, conflicts: 0, productionOnly: 0, emails: 0, kinds: { CREATED: 1, MODIFIED: 1, DELETED: 0 } }
const dash = (o: object) => renderToStaticMarkup(h(SandboxDashboard, { orgSlug: "demo", data: { canOwn: true, past: [], open, ...o } as unknown as Data }))

describe("comparison", () => {
  it("shows both values and who changed it", () => {
    const html = changes({ changes: [change()] })
    for (const t of ["Casual Leave", "Days a year", "12", "15", "Hema", "Review and publish"]) expect(html).toContain(t)
  })
  it("offers a choice for a conflict, which cannot be selected", () => {
    const html = changes({ changes: [change({ conflict: "Production changed this" })] })
    expect(html).toContain("Keep production")
    expect(html).toMatch(/<input[^>]*disabled[^>]*aria-label="Publish Casual Leave"/)
  })
  it("gives an HR Admin nothing to publish with", () => {
    const html = changes({ changes: [change()] }, false)
    expect(html).not.toContain("Review and publish")
    expect(html).not.toContain("checkbox")
  })
  it("says so when there is no difference", () => expect(changes({})).toContain("are the same"))
  it("puts errors first, with the way to fix them", () => {
    const html = renderToStaticMarkup(h(Checks, { checks: [{ title: "Fine", level: "pass", message: "ok", keys: [] }, { title: "Broken", level: "error", message: "bad", fix: "Do this", keys: [] }] }))
    expect(html.indexOf("Broken")).toBeLessThan(html.indexOf("Fine"))
    expect(html).toContain("Do this")
  })
})

describe("dashboard", () => {
  it("lets only a Super Admin create, reset and archive", () => {
    expect(dash({ open: null })).toContain("Create sandbox")
    expect(dash({ open: null, canOwn: false })).not.toContain("Create sandbox")
    expect(dash({})).toContain("Archive")
    expect(dash({ canOwn: false })).not.toContain("</svg>Archive")
  })
  it("does not show an old validation result as current", () => expect(dash({ open: { ...open, validatedAt: "2026-01-01", errors: 4 } })).toContain("Changed since the last check"))
})

it("offers undo only for a publish that is still in place", () => {
  type H = Parameters<typeof Deployments>[0]["data"]
  const row = { id: "d", kind: "PUBLISH", ok: true, by: "Sameer", at: "2026-01-01", note: null, message: null, sandbox: "Policy", count: 1, undone: false, changes: [] }
  const html = (o: object, canOwn = true) => renderToStaticMarkup(h(Deployments, { orgSlug: "demo", data: { canOwn, page: 1, pages: 1, total: 1, rows: [{ ...row, ...o }] } as unknown as H }))
  expect(html({})).toContain("</svg>Undo")
  for (const [o, own] of [[{}, false], [{ undone: true }, true], [{ ok: false }, true], [{ kind: "ROLLBACK" }, true]] as const) expect(html(o, own)).not.toContain("</svg>Undo")
})

it("names the sandbox and the person in the banner", () => {
  const html = renderToStaticMarkup(h(SandboxBanner, { orgSlug: "x", name: "Policy 2027", me: "2", people: [{ id: "1", name: "Test Manager", role: "MANAGER" }, { id: "2", name: "Test HR Admin", role: "HR_ADMIN" }] }))
  for (const t of ["Sandbox: Policy 2027", "Exit sandbox", "Test HR Admin (hr admin)"]) expect(html).toContain(t)
})
