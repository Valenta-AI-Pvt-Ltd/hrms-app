import { esc } from "@/lib/html"
import type { EmailVar } from "@/lib/email-templates"
import { htmlSlots, mayStand, secretInUrl } from "./slots"
import { FONTS, isImage, isLink, NETWORKS, slotOf, type Block, type Box, type Design, type DocNode, type Font, type Picture, type Row, type Settings, type Words } from "./design"

/*
 * Makes the email from a design: tables and inline styles, because Outlook and Gmail ignore most of
 * what a web page may use. Every text and value is escaped here, so nothing a person typed becomes HTML.
 */

export type RenderOptions = {
  specs: EmailVar[]
  vars: Record<string, string>
  company: string
  base: string // the app's address, put before uploaded pictures
  clean: (html: string) => string // makes the HTML of an HTML block safe
}

const SLOT = /\{\{\s*([a-z_]+)\s*\}\}/g
const boxCss = (b: Box) => b.map((n) => `${n}px`).join(" ")
type Css = Record<string, string | number | undefined>
const css = (o: Css) => esc(Object.entries(o).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${k}:${v}`).join(";"))
const TABLE = 'role="presentation" border="0" cellpadding="0" cellspacing="0"'

/** The look of a text block. The canvas uses it too, so both look the same. */
export function wordsLook(b: Words, s: Settings) {
  return {
    font: FONTS[(b.font || s.font) as Font], size: b.size, color: b.color || s.color, align: b.align || s.align, lineHeight: b.lineHeight, spacing: b.spacing,
    weight: b.bold ? "bold" : "normal", style: b.italic ? "italic" : "normal", decoration: b.underline ? "underline" : "none",
  }
}

export function renderDesign(d: Design, o: RenderOptions): string {
  const s = d.settings
  const spec = new Map(o.specs.map((v) => [v.key, v]))
  const url = (href: string) => {
    if (secretInUrl(href, spec)) return "" // publishing refuses it already; this also holds for what is published
    const only = slotOf(href)
    if (only) return isLink(o.vars[only] ?? "") && !slotOf(o.vars[only]) ? o.vars[only] : ""
    const full = href.trim().replace(SLOT, (_, k: string) => encodeURIComponent(o.vars[k] ?? ""))
    return isLink(full) ? full : ""
  }
  const src = (p: string) => (!isImage(p) ? "" : p.startsWith("/") ? o.base + p : p)
  const linkStyle = `color:${s.linkColor};text-decoration:underline`

  const value = (key: string) => {
    const v = o.vars[key] ?? ""
    if (!v) return ""
    const kind = spec.get(key)?.kind
    if (kind === "html") return v // made and escaped by the app itself
    if (kind === "link") return `<a href="${esc(v)}" style="${linkStyle};word-break:break-all">${esc(v)}</a>`
    if (kind === "code") return `<b style="font-size:20px;letter-spacing:1px">${esc(v)}</b>`
    return esc(v).replace(/\r?\n/g, "<br>")
  }
  const fill = (text: string) => {
    let out = "", at = 0
    for (const m of text.matchAll(SLOT)) {
      out += esc(text.slice(at, m.index)) + (spec.has(m[1]) ? value(m[1]) : esc(m[0]))
      at = m.index + m[0].length
    }
    return out + esc(text.slice(at))
  }

  /** Placeholders in cleaned HTML. Inside a tag, such as in a link's address, only the bare value fits, and never a secret. */
  const fillHtml = (html: string) => {
    let out = "", at = 0
    for (const s of htmlSlots(html)) {
      const v = o.vars[s.key] ?? ""
      const kind = spec.get(s.key)?.kind
      out += html.slice(at, s.at)
      if (!spec.has(s.key)) out += esc(s.text)
      else if (s.place === "text") out += value(s.key)
      else if (mayStand(kind, s.place)) out += kind === "link" ? (isLink(v) ? esc(v) : "") : esc(encodeURIComponent(v))
      at = s.at + s.text.length
    }
    return out + html.slice(at)
  }

  const inline = (n: DocNode): string => {
    if (n.type === "hardBreak") return "<br>"
    let out = n.type === "variable" ? value(String(n.attrs?.key)) : fill(n.text ?? "")
    if (!out) return ""
    for (const m of n.marks ?? []) {
      if (m.type === "bold") out = `<strong>${out}</strong>`
      else if (m.type === "italic") out = `<em>${out}</em>`
      else if (m.type === "underline") out = `<u>${out}</u>`
      else if (m.type === "strike") out = `<s>${out}</s>`
      else if (m.type === "textStyle") out = `<span style="${css({ color: m.attrs?.color ?? "", "background-color": m.attrs?.backgroundColor ?? "", "font-family": m.attrs?.fontFamily ? FONTS[m.attrs.fontFamily as Font] : "", "font-size": m.attrs?.fontSize ?? "" })}">${out}</span>`
    }
    // Outside the others, so the whole word is one link. A placeholder that is a link already stays one link.
    const href = url(n.marks?.find((m) => m.type === "link")?.attrs?.href ?? "")
    return href && !out.includes("<a ") ? `<a href="${esc(href)}" style="${linkStyle}">${out}</a>` : out
  }
  const nodes = (list: DocNode[], tag: string): string =>
    list.map((n, i) => {
      const last = i === list.length - 1
      if (n.type === "paragraph") {
        const hasList = n.content?.some((c) => c.type === "variable" && spec.get(String(c.attrs?.key))?.kind === "html")
        const t = hasList ? "div" : tag
        const inner = (n.content ?? []).map(inline).join("")
        return `<${t} style="${css({ margin: last ? "0" : "0 0 12px", "text-align": (n.attrs?.textAlign as string) ?? "", ...(tag !== "p" ? { "font-size": "inherit", "font-weight": "inherit" } : {}) })}">${inner || "<br>"}</${t}>`
      }
      const t = n.type === "orderedList" ? "ol" : "ul"
      const items = (n.content ?? []).map((li) => `<li style="margin:0 0 4px">${nodes(li.content ?? [], "p")}</li>`).join("")
      return `<${t} style="margin:${last ? "0" : "0 0 12px"};padding:0 0 0 24px">${items}</${t}>`
    }).join("")

  const picture = (b: Picture, room: number) => {
    const from = src(b.src)
    if (!from) return b.type === "logo" ? `<b style="${css({ "font-family": FONTS[s.font], "font-size": "20px", color: s.color })}">${esc(o.company)}</b>` : ""
    const width = Math.round(Math.min(b.width || room, room))
    const margin = b.align === "center" ? "0 auto" : b.align === "right" ? "0 0 0 auto" : "0"
    const img = `<img src="${esc(from)}" alt="${esc(b.alt)}" width="${width}"${b.height ? ` height="${b.height}"` : ""} style="${css({ display: "block", width: `${width}px`, "max-width": "100%", height: b.height ? `${b.height}px` : "auto", border: 0, margin, "border-radius": b.radius ? `${b.radius}px` : undefined })}">`
    const href = url(b.href)
    return href ? `<a href="${esc(href)}" style="text-decoration:none">${img}</a>` : img
  }

  /** What is inside a block, and how its cell lines up. Empty: the block is left out. */
  const inside = (b: Block, room: number): { html: string; align?: string; style?: Css } => {
    switch (b.type) {
      case "text":
      case "heading": {
        const l = wordsLook(b, s)
        return {
          html: nodes(b.doc.content ?? [], b.type === "heading" ? `h${b.level}` : "p"), align: l.align === "justify" ? "left" : l.align,
          style: { "font-family": l.font, "font-size": `${l.size}px`, color: l.color, "text-align": l.align, "line-height": l.lineHeight, "letter-spacing": l.spacing ? `${l.spacing}px` : undefined, "font-weight": l.weight, "font-style": l.style, "text-decoration": b.underline ? l.decoration : undefined, "word-break": "break-word" },
        }
      }
      case "image":
      case "logo": return { html: picture(b, room), align: b.align }
      case "video": {
        const img = picture(b, room)
        const href = url(b.href)
        const caption = href && b.caption ? `<div style="${css({ padding: "8px 0 0", "text-align": b.align, "font-family": FONTS[s.font], "font-size": "14px" })}"><a href="${esc(href)}" style="${linkStyle}">&#9654; ${esc(b.caption)}</a></div>` : ""
        return { html: img + caption, align: b.align }
      }
      case "button": {
        const href = url(b.href)
        if (!href) return { html: "" }
        const a = css({ display: b.width ? "block" : "inline-block", padding: `${b.inner[0]}px ${b.inner[1]}px`, "font-family": FONTS[s.font], "font-size": `${b.size}px`, "font-weight": b.bold ? "bold" : "normal", "line-height": 1.3, color: b.color, "text-decoration": "none", "border-radius": `${b.radius}px` })
        const width = Math.min(b.width, room)
        return { align: b.align, html: `<table ${TABLE} align="${b.align}"${width ? ` width="${width}"` : ""} style="${css({ "border-collapse": "separate", width: width ? `${width}px` : undefined, "max-width": "100%" })}"><tr><td align="center" bgcolor="${b.fill}" style="${css({ "background-color": b.fill, "border-radius": `${b.radius}px` })}"><a href="${esc(href)}" style="${a}">${fill(b.text)}</a></td></tr></table>` }
      }
      case "divider": return { align: "center", html: `<table ${TABLE} align="center" width="${b.width}%" style="width:${b.width}%"><tr><td style="border-top:${b.thickness}px solid ${b.color};font-size:0;line-height:0">&nbsp;</td></tr></table>` }
      case "spacer": return { html: "&nbsp;", style: { height: `${b.height}px`, "font-size": "0", "line-height": `${b.height}px` } }
      case "social": {
        const items = b.items.flatMap((i) => {
          const href = url(i.href)
          return href ? [`<td style="padding:0 ${b.gap / 2}px"><a href="${esc(href)}"><img src="${esc(`${o.base}/email-assets/${i.net}.png`)}" alt="${NETWORKS[i.net]}" width="${b.size}" height="${b.size}" style="display:block;border:0;width:${b.size}px;height:${b.size}px"></a></td>`] : []
        })
        return { align: b.align, html: items.length ? `<table ${TABLE} align="${b.align}"><tr>${items.join("")}</tr></table>` : "" }
      }
      case "html": return { html: fillHtml(o.clean(b.html)), style: { "font-family": FONTS[s.font], "font-size": `${s.size}px`, color: s.color } }
    }
  }

  const blockHtml = (b: Block, colWidth: number) => {
    const room = Math.max(20, colWidth - b.pad[1] - b.pad[3] - b.margin[1] - b.margin[3])
    const i = inside(b, room)
    if (!i.html) return ""
    const cell = `<td${i.align ? ` align="${i.align}"` : ""}${b.bg ? ` bgcolor="${b.bg}"` : ""} style="${css({ padding: boxCss(b.pad), "background-color": b.bg, ...i.style })}">${i.html}</td>`
    // Outlook ignores margins, so the space outside is a cell around it
    const table = `<table ${TABLE} width="100%"><tr>${cell}</tr></table>`
    return b.margin.some(Boolean) ? `<table ${TABLE} width="100%"><tr><td style="padding:${boxCss(b.margin)}">${table}</td></tr></table>` : table
  }

  const rowHtml = (r: Row) => {
    const width = s.width - r.pad[1] - r.pad[3] - r.border * 2
    const total = r.cols.reduce((n, c) => n + c.width, 0)
    const cols = r.cols.map((c) => {
      const pct = Math.round((c.width / total) * 1000) / 10
      return `<td${r.stack && r.cols.length > 1 ? ' class="col"' : ""} width="${pct}%" valign="${r.valign}" style="width:${pct}%;vertical-align:${r.valign}">${c.blocks.map((b) => blockHtml(b, (width * pct) / 100)).join("") || "&nbsp;"}</td>`
    })
    const bgImage = src(r.bgImage)
    const style = css({ padding: boxCss(r.pad), "background-color": r.bg, "background-image": bgImage ? `url('${bgImage}')` : undefined, "background-size": bgImage ? "cover" : undefined, "background-position": bgImage ? "center" : undefined, border: r.border ? `${r.border}px solid ${r.borderColor}` : undefined, "border-radius": r.radius ? `${r.radius}px` : undefined })
    return `<table ${TABLE} width="100%" style="border-collapse:separate"><tr><td${r.bg ? ` bgcolor="${r.bg}"` : ""}${bgImage ? ` background="${esc(bgImage)}"` : ""} style="${style}"><table ${TABLE} width="100%"><tr>${cols.join("")}</tr></table></td></tr></table>`
  }

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting">
<style>table{border-spacing:0}img{-ms-interpolation-mode:bicubic}@media only screen and (max-width:${Math.min(s.width, 600)}px){.col{display:block!important;width:100%!important;box-sizing:border-box}}</style></head>
<body style="margin:0;padding:0;background-color:${s.bg}">
<table ${TABLE} width="100%" bgcolor="${s.bg}" style="background-color:${s.bg}"><tr><td align="center" style="padding:${boxCss(s.pad)}">
<!--[if mso]><table ${TABLE} width="${s.width}"><tr><td><![endif]-->
<table ${TABLE} width="100%" bgcolor="${s.contentBg}" style="max-width:${s.width}px;background-color:${s.contentBg}"><tr><td align="${s.align}">
${d.rows.map(rowHtml).join("\n")}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`
}
