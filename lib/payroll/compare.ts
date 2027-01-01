import { D, paisa, sum, text, ZERO, type Money } from "@/lib/payroll/money"

// Compares a calculated month with the sheet of the payroll that the company uses today.
// Column names come from lib/read-sheet.ts: small letters only, without spaces, numbers and signs.

export type OwnResult = { code: string; name: string; ok: boolean; gross: Money; deductions: Money; net: Money; lines: { code: string; name: string; amount: Money }[] }
export type Difference = { label: string; old: string; now: string; difference: string }
export type Comparison = {
  compared: string[]
  /** Columns of the file that nothing here has the name of */
  ignored: string[]
  same: number
  different: { code: string; name: string; cells: Difference[] }[]
  onlyHere: { code: string; name: string }[]
  onlyFile: string[]
  /** In both, but without a salary here because of a problem */
  waiting: { code: string; name: string }[]
  net: Difference
}

const small = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "")
const CODE = ["employeecode", "empcode", "code", "employeeno", "empno", "employeenumber", "employeeid", "empid"]
const TOTALS = { gross: ["gross", "grosssalary", "grosspay", "grossearnings", "totalearnings"], deductions: ["deductions", "alldeductions", "totaldeductions"], net: ["net", "netsalary", "netpay", "takehome"] } as const
const LABEL = { gross: "Gross salary", deductions: "Deductions", net: "Net salary" } as const
const NOT_MONEY = ["name", "employeename", "department", "designation", "paiddays", "unpaiddays"]

/** Null when it is not an amount. An empty cell and "-" are zero. */
export function oldAmount(v: string | undefined): Money | null {
  const s = (v ?? "").replace(/[₹,\s]/g, "")
  if (s === "" || s === "-") return ZERO
  // A spreadsheet can keep 0.1 + 0.2 as 0.30000000000000004
  return /^-?\d{1,12}(\.\d{1,20})?$/.test(s) ? paisa(D(s)) : null
}

/** Differences below one rupee count as equal, because every payroll rounds in its own way. */
export function compareWithOld(rows: Record<string, string>[], own: OwnResult[]): { errors: string[] } | Comparison {
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const find = (names: readonly string[]) => names.find((n) => columns.includes(n))
  const codeColumn = find(CODE), netColumn = find(TOTALS.net)
  if (!codeColumn) return { errors: ["The file needs a column with the name Employee code"] }
  if (!netColumn) return { errors: ["The file needs a column with the name Net salary"] }

  const used = new Set<string>([codeColumn]), checks: { column: string; label: string; of: (r: OwnResult) => Money }[] = []
  for (const k of ["gross", "deductions", "net"] as const) { const c = find(TOTALS[k]); if (c) { used.add(c); checks.push({ column: c, label: LABEL[k], of: (r) => r[k] }) } }
  // A line for an earlier month has a longer name and the same code: the code is what counts
  const parts = new Map<string, string>()
  for (const l of own.flatMap((r) => r.lines)) { const n = parts.get(l.code); if (n === undefined || l.name.length < n.length) parts.set(l.code, l.name) }
  for (const [code, name] of parts) {
    const c = [small(code), small(name)].find((n) => n && columns.includes(n) && !used.has(n))
    if (c) { used.add(c); checks.push({ column: c, label: name, of: (r) => sum(r.lines.filter((l) => l.code === code).map((l) => l.amount)) }) }
  }

  const errors: string[] = [], file = new Map<string, Money[]>()
  rows.forEach((r, i) => {
    const code = (r[codeColumn] ?? "").trim().toLowerCase(), at = `Row ${i + 2}`
    if (!code) { errors.push(`${at}: the employee code is missing`); return }
    if (file.has(code)) { errors.push(`${at}: ${r[codeColumn]} is in the file twice`); return }
    if (!(r[netColumn] ?? "").trim()) errors.push(`${at}: the net salary is missing`)
    file.set(code, checks.map((c) => { const v = oldAmount(r[c.column]); if (!v) errors.push(`${at}: ${r[c.column].slice(0, 30)} is not an amount`); return v ?? ZERO }))
  })
  if (errors.length) return { errors }

  const cell = (label: string, old: Money, now: Money): Difference => ({ label, old: text(old), now: text(now), difference: text(now.minus(old)) })
  const out: Comparison = { compared: checks.map((c) => c.label), ignored: columns.filter((c) => !used.has(c) && !NOT_MONEY.includes(c)), same: 0, different: [], onlyHere: [], onlyFile: [], waiting: [], net: cell("Net salary", ZERO, ZERO) }
  const who = (r: OwnResult) => ({ code: r.code, name: r.name }), at = checks.findIndex((c) => c.column === netColumn)
  let was = ZERO, is = ZERO
  for (const r of own) {
    const old = file.get(r.code.trim().toLowerCase())
    if (!old) { out.onlyHere.push(who(r)); continue }
    if (!r.ok) { out.waiting.push(who(r)); continue }
    was = was.plus(old[at]); is = is.plus(r.net)
    const cells = checks.map((c, i) => ({ now: c.of(r), old: old[i], label: c.label })).filter((c) => c.now.minus(c.old).abs().gte(1)).map((c) => cell(c.label, c.old, c.now))
    if (cells.length) out.different.push({ ...who(r), cells })
    else out.same++
  }
  const here = new Set(own.map((r) => r.code.trim().toLowerCase()))
  out.onlyFile = rows.map((r) => r[codeColumn].trim()).filter((c) => !here.has(c.toLowerCase()))
  out.net = cell("Net salary", was, is)
  return out
}
