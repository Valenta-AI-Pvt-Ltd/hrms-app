import { z } from "zod"

/*
 * What a designed email is: global settings, then rows of one to four columns, then blocks in each
 * column. This is what the editor changes and what the database keeps. The HTML is always made from
 * it (html.ts) and never read back. Everything from a browser or an imported file goes through
 * designSchema, which drops or refuses what an email cannot hold.
 */

export const FONTS = {
  Arial: "Arial,Helvetica,sans-serif",
  "Segoe UI": "'Segoe UI',Arial,sans-serif",
  Verdana: "Verdana,Geneva,sans-serif",
  Tahoma: "Tahoma,Geneva,sans-serif",
  "Trebuchet MS": "'Trebuchet MS',Arial,sans-serif",
  Georgia: "Georgia,'Times New Roman',serif",
  "Times New Roman": "'Times New Roman',Times,serif",
  "Courier New": "'Courier New',Courier,monospace",
} as const
export type Font = keyof typeof FONTS
export const FONT_NAMES = Object.keys(FONTS) as Font[]

export const NETWORKS = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", x: "X", youtube: "YouTube", whatsapp: "WhatsApp" } as const
export type Network = keyof typeof NETWORKS

/* ---------------- Links and pictures ---------------- */

const ONLY_SLOT = /^\{\{\s*([a-z_]+)\s*\}\}$/
/** The placeholder a link consists of, such as {{link}}. */
export const slotOf = (s: string) => ONLY_SLOT.exec(s.trim())?.[1] ?? null
/** A link that is safe in an email. A placeholder may be part of it. */
export const isLink = (s: string) => s.length <= 2000 && (slotOf(s) !== null || /^(https?:\/\/[^\s"'<>\\]+|mailto:[^\s"'<>\\]+|tel:[+\d()\s-]+)$/i.test(s.trim()))
export const IMAGE_PATH = "/api/email-images/"
/** One of our uploaded pictures, or a picture on another secure site. */
export const isImage = (s: string) => s.length <= 2000 && (/^\/api\/email-images\/[a-f0-9]{32}$/.test(s) || /^https:\/\/[^\s"'<>\\()]+$/i.test(s))

/* ---------------- Formatted text ---------------- */

// The part of Tiptap's document format that an email can show
export type Mark = { type: "bold" | "italic" | "underline" | "strike" | "link" | "textStyle"; attrs?: Record<string, string | null> }
export type DocNode = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: Mark[]; content?: DocNode[] }

const hex = (v: unknown): string | null => {
  if (typeof v !== "string") return null
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${[...v.slice(1)].map((c) => c + c).join("")}`.toLowerCase()
  const rgb = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*1(?:\.0+)?\s*)?\)$/.exec(v)
  return rgb ? `#${rgb.slice(1).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")}` : null
}
const fontName = (v: unknown): Font | null => {
  const first = typeof v === "string" ? v.split(",")[0].replace(/["']/g, "").trim().toLowerCase() : ""
  return FONT_NAMES.find((f) => f.toLowerCase() === first) ?? null
}
const px = (v: unknown): string | null => {
  const n = typeof v === "string" ? /^(\d{1,3})(?:\.\d+)?px$/.exec(v)?.[1] : null
  return n && Number(n) >= 8 && Number(n) <= 96 ? `${n}px` : null
}

const PARENTS: Record<string, string[]> = { doc: ["paragraph", "bulletList", "orderedList"], bulletList: ["listItem"], orderedList: ["listItem"], listItem: ["paragraph", "bulletList", "orderedList"], paragraph: ["text", "hardBreak", "variable"] }

function cleanMarks(marks: unknown): Mark[] {
  if (!Array.isArray(marks)) return []
  return marks.slice(0, 10).flatMap((m): Mark[] => {
    const a = (m?.attrs ?? {}) as Record<string, unknown>
    if (["bold", "italic", "underline", "strike"].includes(m?.type)) return [{ type: m.type }]
    if (m?.type === "link") return typeof a.href === "string" && isLink(a.href) ? [{ type: "link", attrs: { href: a.href.trim() } }] : []
    if (m?.type !== "textStyle") return []
    const attrs = Object.fromEntries(Object.entries({ color: hex(a.color), backgroundColor: hex(a.backgroundColor), fontFamily: fontName(a.fontFamily), fontSize: px(a.fontSize) }).filter(([, v]) => v))
    return Object.keys(attrs).length ? [{ type: "textStyle", attrs }] : []
  })
}

function cleanNode(n: unknown, parent: string, depth: number, left: { n: number }): DocNode[] {
  const node = n as DocNode | null
  if (!node || typeof node !== "object" || depth > 12 || --left.n < 0 || !PARENTS[parent]?.includes(node.type)) return []
  const marks = cleanMarks(node.marks)
  const withMarks = marks.length ? { marks } : {}
  if (node.type === "text") return typeof node.text === "string" && node.text ? [{ type: "text", text: node.text.slice(0, 10_000), ...withMarks }] : []
  if (node.type === "hardBreak") return [{ type: "hardBreak" }]
  if (node.type === "variable") {
    const key = node.attrs?.key
    return typeof key === "string" && /^[a-z_]{1,40}$/.test(key) ? [{ type: "variable", attrs: { key }, ...withMarks }] : []
  }
  const content = (Array.isArray(node.content) ? node.content : []).flatMap((c) => cleanNode(c, node.type, depth + 1, left))
  if (node.type !== "paragraph") return content.length ? [{ type: node.type, content }] : []
  const align = node.attrs?.textAlign
  return [{ type: "paragraph", ...(["left", "center", "right", "justify"].includes(align as string) ? { attrs: { textAlign: align } } : {}), ...(content.length ? { content } : {}) }]
}

/** Keeps only what an email can show. Anything else in the text, such as pasted code, is dropped. */
export function cleanDoc(doc: unknown): DocNode {
  const left = { n: 3000 }
  const content = ((doc as DocNode | null)?.content ?? []) as unknown[]
  const out = Array.isArray(content) ? content.flatMap((c) => cleanNode(c, "doc", 0, left)) : []
  return { type: "doc", content: out.length ? out : [{ type: "paragraph" }] }
}

/* ---------------- Blocks, rows and settings ---------------- */

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #3a5a8c")
const noColor = z.union([color, z.literal("")])
const num = (min: number, max: number) => z.number().min(min).max(max)
const side = num(0, 200)
const box = z.tuple([side, side, side, side]) // top, right, bottom, left
const align = z.enum(["left", "center", "right"])
const id = z.string().regex(/^[a-z0-9]{4,20}$/)
const link = z.string().max(2000).refine((s) => !s || isLink(s), "A link must start with https://, http://, mailto: or tel:")
const image = z.string().max(2000).refine((s) => !s || isImage(s), "A picture must be uploaded, or be a link that starts with https://")
const base = { id, margin: box, pad: box, bg: noColor }
const words = {
  ...base,
  doc: z.unknown().transform(cleanDoc),
  font: z.union([z.enum(FONT_NAMES as [Font, ...Font[]]), z.literal("")]), // empty: the email's own
  size: num(8, 96),
  color: noColor,
  align: z.union([align, z.literal("justify"), z.literal("")]),
  lineHeight: num(1, 3),
  spacing: num(-2, 20),
  bold: z.boolean(), italic: z.boolean(), underline: z.boolean(),
}
const picture = { ...base, src: image, alt: z.string().max(300), width: num(0, 1000), height: num(0, 2000), align, radius: num(0, 200), href: link } // width 0: as wide as the column, height 0: by itself

const block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), ...words }),
  z.object({ type: z.literal("heading"), level: z.union([z.literal(1), z.literal(2), z.literal(3)]), ...words }),
  z.object({ type: z.literal("image"), ...picture }),
  z.object({ type: z.literal("logo"), ...picture }),
  z.object({ type: z.literal("video"), ...picture, caption: z.string().max(200) }),
  z.object({ type: z.literal("button"), ...base, text: z.string().max(200), href: link, fill: color, color, size: num(8, 48), radius: num(0, 100), align, inner: z.tuple([num(0, 60), num(0, 120)]), width: num(0, 1000), bold: z.boolean() }),
  z.object({ type: z.literal("divider"), ...base, color, thickness: num(1, 20), width: num(5, 100) }),
  z.object({ type: z.literal("spacer"), ...base, height: num(4, 300) }),
  z.object({ type: z.literal("social"), ...base, items: z.array(z.object({ net: z.enum(Object.keys(NETWORKS) as [Network, ...Network[]]), href: link })).max(6), size: num(16, 64), gap: num(0, 40), align }),
  z.object({ type: z.literal("html"), ...base, html: z.string().max(20_000) }),
])
const row = z.object({
  id, kind: z.enum(["section", "header", "footer"]),
  cols: z.array(z.object({ width: num(10, 100), blocks: z.array(block).max(50) })).min(1).max(4),
  bg: noColor, bgImage: image, pad: box, border: num(0, 20), borderColor: color, radius: num(0, 100),
  valign: z.enum(["top", "middle", "bottom"]), stack: z.boolean(),
})
const settings = z.object({ bg: color, contentBg: color, width: num(320, 900), font: z.enum(FONT_NAMES as [Font, ...Font[]]), size: num(8, 40), color, linkColor: color, align, pad: box })

export const designSchema = z.object({ version: z.literal(1), settings, rows: z.array(row).max(60) })
export type Design = z.infer<typeof designSchema>
export type Row = Design["rows"][number]
export type Block = Row["cols"][number]["blocks"][number]
export type BlockType = Block["type"]
export type Settings = Design["settings"]
export type Box = [number, number, number, number]
export type Words = Extract<Block, { type: "text" | "heading" }>
export type Picture = Extract<Block, { type: "image" | "logo" | "video" }>

export const MAX_DESIGN_CHARS = 300_000

/* ---------------- New ones ---------------- */

export const newId = () => Math.random().toString(36).slice(2, 12).padEnd(8, "0")
export const paragraph = (...content: DocNode[]): DocNode => ({ type: "paragraph", ...(content.length ? { content } : {}) })
export const plain = (text: string): DocNode => ({ type: "text", text })
export const variable = (key: string): DocNode => ({ type: "variable", attrs: { key } })
export const docOf = (...content: DocNode[]): DocNode => ({ type: "doc", content })

export const SETTINGS: Settings = { bg: "#f4f6f8", contentBg: "#ffffff", width: 600, font: "Arial", size: 15, color: "#0a2735", linkColor: "#3a5a8c", align: "left", pad: [24, 12, 24, 12] }

const common = () => ({ id: newId(), margin: [0, 0, 0, 0] as Box, pad: [8, 24, 8, 24] as Box, bg: "" })
export const textBlock = (doc: DocNode, more: Partial<Words> = {}): Block =>
  ({ ...common(), type: "text", doc, font: "", size: 15, color: "", align: "", lineHeight: 1.6, spacing: 0, bold: false, italic: false, underline: false, ...more }) as Block
const pictureOf = (type: "image" | "logo" | "video", more: Partial<Picture> = {}) => ({ ...common(), type, src: "", alt: "", width: 0, height: 0, align: "center", radius: 0, href: "", ...more }) as Block

export function newBlock(type: BlockType): Block {
  switch (type) {
    case "text": return textBlock(docOf(paragraph(plain("Write your text here."))))
    case "heading": return { ...textBlock(docOf(paragraph(plain("Your heading")))), type: "heading", level: 1, size: 26, lineHeight: 1.3, bold: true } as Block
    case "image": return pictureOf("image")
    case "logo": return pictureOf("logo", { width: 140, alt: "Company logo", pad: [16, 24, 16, 24] })
    case "video": return { ...pictureOf("video"), caption: "Watch the video" } as Block
    case "button": return { ...common(), type: "button", text: "Click here", href: "", fill: "#3a5a8c", color: "#ffffff", size: 15, radius: 8, align: "center", inner: [12, 24], width: 0, bold: true, pad: [12, 24, 12, 24] }
    case "divider": return { ...common(), type: "divider", color: "#e5e7eb", thickness: 1, width: 100, pad: [12, 24, 12, 24] }
    case "spacer": return { ...common(), type: "spacer", height: 24, pad: [0, 0, 0, 0] }
    case "social": return { ...common(), type: "social", items: [{ net: "linkedin", href: "" }, { net: "facebook", href: "" }, { net: "instagram", href: "" }], size: 32, gap: 8, align: "center" }
    case "html": return { ...common(), type: "html", html: "<p>Your own HTML</p>" }
  }
}

export const newRow = (blocks: Block[][], more: Partial<Row> = {}): Row => ({
  id: newId(), kind: "section", cols: blocks.map((b) => ({ width: Math.round(1000 / blocks.length) / 10, blocks: b })),
  bg: "", bgImage: "", pad: [0, 0, 0, 0], border: 0, borderColor: "#e5e7eb", radius: 0, valign: "top", stack: true, ...more,
})

export type LayoutType = "one" | "two" | "three" | "image-text" | "header" | "footer"
export function newLayout(type: LayoutType): Row {
  switch (type) {
    case "one": return newRow([[]])
    case "two": return newRow([[], []])
    case "three": return newRow([[], [], []])
    case "image-text": return newRow([[pictureOf("image")], [newBlock("heading"), newBlock("text")]].map((l) => l.map((b) => (b.type === "heading" ? { ...b, size: 20 } : b))), { valign: "middle" })
    case "header": return headerRow()
    case "footer": return footerRow()
  }
}

export const headerRow = () => newRow([[newBlock("logo")]], { kind: "header", pad: [8, 0, 8, 0] })
export const footerRow = () => newRow([[textBlock(docOf(paragraph(plain("Sent by "), variable("company_name"), plain(" HRMS"))), { size: 12, color: "#6b7280", align: "center" })]], { kind: "footer", pad: [12, 0, 12, 0] })
export const blankDesign = (): Design => ({ version: 1, settings: { ...SETTINGS }, rows: [] })

/** Plain wording as a design: a header, the text, a button for a link on its own line, and a footer. Used for the original emails. */
export function designFromText(body: string, buttonText: (key: string) => string | undefined): Design {
  const inline = (line: string): DocNode[] =>
    line.split(/(\*\*.+?\*\*)/).filter(Boolean).flatMap((part) => {
      const bold = /^\*\*(.+)\*\*$/.exec(part)
      return (bold?.[1] ?? part).split(/(\{\{[a-z_]+\}\})/).filter(Boolean).map((t) => ({ ...(slotOf(t) ? variable(slotOf(t)!) : plain(t)), ...(bold ? { marks: [{ type: "bold" as const }] } : {}) }))
    })
  const blocks: Block[] = []
  let paragraphs: DocNode[] = []
  const flush = () => {
    if (paragraphs.length) blocks.push(textBlock(docOf(...paragraphs)))
    paragraphs = []
  }
  for (const p of body.split("\n\n")) {
    const key = slotOf(p)
    const button = key && buttonText(key)
    if (button) {
      flush()
      blocks.push({ ...newBlock("button"), text: button, href: `{{${key}}}`, align: "left" } as Block)
    } else paragraphs.push(paragraph(...p.split("\n").flatMap((l, i) => [...(i ? [{ type: "hardBreak" }] : []), ...inline(l)])))
  }
  flush()
  const header = newRow([[{ ...textBlock(docOf(paragraph(variable("company_name"))), { size: 18, bold: true, color: "#ffffff" }) }]], { kind: "header", bg: "#0a2735", pad: [12, 0, 12, 0] })
  return { version: 1, settings: { ...SETTINGS }, rows: [header, newRow([blocks], { pad: [16, 0, 16, 0] }), { ...footerRow(), bg: "#f9fafb" }] }
}
