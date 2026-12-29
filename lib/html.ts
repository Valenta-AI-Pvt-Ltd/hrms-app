const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
/** Text made safe to put inside HTML. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c])
