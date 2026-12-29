import "server-only"
import sanitize from "sanitize-html"
import { appUrl } from "@/lib/app-url"
import { renderDesign } from "@/lib/email-builder/html"
import type { Design } from "@/lib/email-builder/design"
import { fillSubject, type EmailEvent } from "@/lib/email-templates"

const SIZE = /^\d{1,4}(px|%|em)?$/
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s,.%]+\)|[a-z]{3,20})$/i
const SPACE = /^(-?\d{1,3}(px|em|%)?|auto)(\s+(-?\d{1,3}(px|em|%)?|auto)){0,3}$/

/** The HTML of an HTML block without scripts, forms, frames, styles that reach outside, or odd links. */
export const cleanHtml = (html: string) =>
  sanitize(html, {
    allowedTags: ["p", "div", "span", "br", "hr", "b", "strong", "i", "em", "u", "s", "small", "sub", "sup", "a", "img", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "code", "table", "thead", "tbody", "tfoot", "tr", "td", "th", "center", "font"],
    allowedAttributes: { "*": ["style", "align", "valign", "width", "height", "bgcolor", "title"], a: ["href"], img: ["src", "alt"], table: ["border", "cellpadding", "cellspacing", "role"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan"], font: ["color", "face", "size"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    allowedStyles: {
      "*": {
        color: [COLOR], "background-color": [COLOR], "font-size": [SIZE], "font-weight": [/^(bold|normal|[1-9]00)$/], "font-style": [/^(italic|normal)$/], "font-family": [/^[\w\s,'"-]{1,120}$/],
        "text-align": [/^(left|right|center|justify)$/], "text-decoration": [/^(none|underline|line-through)$/], "line-height": [/^\d{1,3}(\.\d+)?(px|em|%)?$/], "letter-spacing": [SPACE],
        padding: [SPACE], margin: [SPACE], width: [SIZE], "max-width": [SIZE], height: [SIZE], border: [/^[\w\s#(),.%-]{1,60}$/], "border-radius": [SPACE], "border-collapse": [/^(collapse|separate)$/], display: [/^(block|inline-block|inline|none)$/], "vertical-align": [/^(top|middle|bottom|baseline)$/],
      },
    },
  })

/** The finished email: exactly what is sent, previewed and tested. */
export function buildEmail(event: EmailEvent, subject: string, design: Design, vars: Record<string, string>) {
  return { subject: fillSubject(subject, vars), html: renderDesign(design, { specs: event.vars, vars, company: vars.company_name ?? "", base: appUrl(), clean: cleanHtml }) }
}
