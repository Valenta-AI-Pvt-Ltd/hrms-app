// Reads a .csv or .xlsx file in the browser. The first row names the columns.
const MAX_FILE_BYTES = 5 * 1024 * 1024
const MAX_ROWS = 1000

const key = (h: unknown) => String(h ?? "").toLowerCase().replace(/[^a-z]/g, "")

function cellText(v: unknown): string {
  if (v === null || v === undefined) return ""
  // Add 12 hours so the calendar day is right whichever time zone the date was read in
  if (v instanceof Date) return new Date(v.getTime() + 12 * 3600000).toISOString().slice(0, 10)
  return String(v).trim()
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += c
    } else if (c === '"') quoted = true
    else if (c === ",") { row.push(cell); cell = "" }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++
      row.push(cell); rows.push(row); row = []; cell = ""
    } else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

/** The rows under the column names, or a message about what is wrong. Column names lose spaces and capitals. */
export async function readSheet(file: File): Promise<Record<string, string>[] | string> {
  if (file.size > MAX_FILE_BYTES) return "That file is larger than 5 MB"
  let grid: unknown[][]
  if (file.name.toLowerCase().endsWith(".csv")) grid = parseCsv((await file.text()).replace(/^\uFEFF/, ""))
  else {
    const { default: readXlsxFile } = await import("read-excel-file")
    grid = await readXlsxFile(file)
  }
  const head = (grid[0] ?? []).map(key)
  const rows = grid
    .slice(1)
    .filter((r) => r.some((c) => cellText(c)))
    .map((r) => Object.fromEntries(head.map((h, i) => [h, cellText(r[i]).slice(0, 2000)]).filter(([h]) => h)))
  if (!rows.length) return "The file has no rows under the first line"
  if (rows.length > MAX_ROWS) return `The file has ${rows.length} rows. Import up to ${MAX_ROWS} at a time.`
  return rows
}
