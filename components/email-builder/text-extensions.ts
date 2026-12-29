import { InputRule, mergeAttributes, Node, type Extensions } from "@tiptap/core"
import { TextAlign } from "@tiptap/extension-text-align"
import { BackgroundColor, Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style"
import { StarterKit } from "@tiptap/starter-kit"
import { isLink } from "@/lib/email-builder/design"

/** A placeholder in the text. One piece, so formatting or deleting can never leave half of it behind. */
export const Variable = Node.create<{ labels: Record<string, string> }>({
  name: "variable",
  group: "inline",
  inline: true,
  atom: true,
  addOptions: () => ({ labels: {} }),
  addAttributes: () => ({ key: { default: "", parseHTML: (e) => e.getAttribute("data-variable"), renderHTML: (a) => ({ "data-variable": a.key }) } }),
  parseHTML: () => [{ tag: "span[data-variable]" }],
  renderHTML({ node, HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: "eb-variable", title: `{{${node.attrs.key}}}` }), this.options.labels[node.attrs.key] ?? `{{${node.attrs.key}}}`]
  },
  renderText: ({ node }) => `{{${node.attrs.key}}}`,
  addInputRules() {
    // Typing {{first_name}} by hand works too
    return [new InputRule({
      find: /\{\{([a-z_]+)\}\}$/,
      handler: ({ state, range, match }) => {
        if (!(match[1] in this.options.labels)) return null
        state.tr.replaceWith(range.from, range.to, this.type.create({ key: match[1] }))
      },
    })]
  },
})

export const textExtensions = (labels: Record<string, string>): Extensions => [
  StarterKit.configure({
    // What an email cannot show well, or the builder has its own block for. Undo is the builder's own.
    heading: false, blockquote: false, code: false, codeBlock: false, horizontalRule: false, dropcursor: false, gapcursor: false, trailingNode: false, undoRedo: false,
    link: { openOnClick: false, autolink: true, HTMLAttributes: { target: null, rel: null, class: null }, isAllowedUri: (url) => isLink(url ?? "") },
  }),
  TextStyle, Color, BackgroundColor, FontFamily, FontSize,
  TextAlign.configure({ types: ["paragraph"], alignments: ["left", "center", "right", "justify"] }),
  Variable.configure({ labels }),
]
