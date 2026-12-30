import { newId, type Block, type Design, type Row } from "./design"

/* Changes to a design. Each returns a new design and leaves untouched blocks as they are, so only what changed is drawn again. */

/** Where something is dropped: in a column before the block at `index`, or as a row of its own before the row at `at`. */
export type Target = { row: string; col: number; index: number } | { at: number }

export const allBlocks = (d: Design): Block[] => d.rows.flatMap((r) => r.cols.flatMap((c) => c.blocks))
export const findBlock = (d: Design, id: string) => allBlocks(d).find((b) => b.id === id)
export const rowOf = (d: Design, id: string) => d.rows.find((r) => r.id === id || r.cols.some((c) => c.blocks.some((b) => b.id === id)))

const inColumns = (d: Design, change: (blocks: Block[], row: Row, col: number) => Block[]): Design => ({
  ...d,
  rows: d.rows.map((r) => {
    const cols = r.cols.map((c, i) => {
      const blocks = change(c.blocks, r, i)
      return blocks === c.blocks ? c : { ...c, blocks }
    })
    return cols.every((c, i) => c === r.cols[i]) ? r : { ...r, cols }
  }),
})

export const patchBlock = (d: Design, id: string, patch: Partial<Block>): Design =>
  inColumns(d, (l) => (l.some((b) => b.id === id) ? l.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)) : l))
export const patchRow = (d: Design, id: string, patch: Partial<Row>): Design => ({ ...d, rows: d.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) })

const putRow = (d: Design, row: Row, at: number): Design => ({ ...d, rows: [...d.rows.slice(0, at), row, ...d.rows.slice(at)] })
const oneColumn = (block: Block): Row => ({ id: newId(), kind: "section", cols: [{ width: 100, blocks: [block] }], bg: "", bgImage: "", pad: [0, 0, 0, 0], border: 0, borderColor: "#e5e7eb", radius: 0, valign: "top", stack: true })

export function insertBlock(d: Design, block: Block, t: Target): Design {
  if ("at" in t) return putRow(d, oneColumn(block), t.at)
  return inColumns(d, (l, r, col) => (r.id === t.row && col === t.col ? [...l.slice(0, t.index), block, ...l.slice(t.index)] : l))
}
export const insertRow = putRow

export const removeId = (d: Design, id: string): Design =>
  d.rows.some((r) => r.id === id) ? { ...d, rows: d.rows.filter((r) => r.id !== id) } : inColumns(d, (l) => (l.some((b) => b.id === id) ? l.filter((b) => b.id !== id) : l))

export function moveBlock(d: Design, id: string, t: Target): Design {
  const block = findBlock(d, id)
  if (!block) return d
  if (!("at" in t)) {
    // Taking the block out first moves the ones after it in the same column up by one
    const col = d.rows.find((r) => r.id === t.row)?.cols[t.col]
    const from = col?.blocks.findIndex((b) => b.id === id) ?? -1
    const index = from >= 0 && from < t.index ? t.index - 1 : t.index
    return from === index ? d : insertBlock(removeId(d, id), block, { ...t, index })
  }
  return insertBlock(removeId(d, id), block, t)
}

export function moveRow(d: Design, id: string, at: number): Design {
  const from = d.rows.findIndex((r) => r.id === id)
  if (from < 0) return d
  const to = from < at ? at - 1 : at
  return from === to ? d : putRow(removeId(d, id), d.rows[from], to)
}

const freshBlock = (b: Block): Block => ({ ...structuredClone(b), id: newId() })
export const freshRow = (r: Row): Row => ({ ...structuredClone(r), id: newId(), cols: r.cols.map((c) => ({ ...c, blocks: c.blocks.map(freshBlock) })) })

/** A copy right after the original. Returns the new id too, to select it. */
export function duplicateId(d: Design, id: string): { design: Design; id: string } {
  const at = d.rows.findIndex((r) => r.id === id)
  if (at >= 0) {
    const row = freshRow(d.rows[at])
    return { design: putRow(d, row, at + 1), id: row.id }
  }
  let copy = ""
  const design = inColumns(d, (l) => {
    const i = l.findIndex((b) => b.id === id)
    if (i < 0) return l
    const block = freshBlock(l[i])
    copy = block.id
    return [...l.slice(0, i + 1), block, ...l.slice(i + 1)]
  })
  return { design, id: copy || id }
}

/** One step up or down. A block at the end of its column goes to the row above or below. */
export function nudge(d: Design, id: string, by: -1 | 1): Design {
  const ri = d.rows.findIndex((r) => r.id === id)
  if (ri >= 0) return ri + by < 0 || ri + by >= d.rows.length ? d : moveRow(d, id, by < 0 ? ri - 1 : ri + 2)
  for (const [i, r] of d.rows.entries()) {
    for (const [col, c] of r.cols.entries()) {
      const at = c.blocks.findIndex((b) => b.id === id)
      if (at < 0) continue
      if (at + by >= 0 && at + by < c.blocks.length) return moveBlock(d, id, { row: r.id, col, index: by < 0 ? at - 1 : at + 2 })
      const next = d.rows[i + by]
      if (!next) return d
      const nextCol = Math.min(col, next.cols.length - 1)
      return moveBlock(d, id, { row: next.id, col: nextCol, index: by < 0 ? next.cols[nextCol].blocks.length : 0 })
    }
  }
  return d
}

/** Changes the columns of a row. Blocks of a column that goes away move to the last one that stays. */
export function setColumns(d: Design, id: string, widths: number[]): Design {
  const r = d.rows.find((x) => x.id === id)
  if (!r) return d
  const cols = widths.map((width, i) => ({ width, blocks: r.cols[i]?.blocks ?? [] }))
  const extra = r.cols.slice(widths.length).flatMap((c) => c.blocks)
  if (extra.length) cols[cols.length - 1] = { ...cols[cols.length - 1], blocks: [...cols[cols.length - 1].blocks, ...extra] }
  return patchRow(d, id, { cols })
}
