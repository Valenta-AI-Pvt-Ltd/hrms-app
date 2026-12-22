import { opensInBrowser } from "@/lib/document-types"

/** Sends a stored file: shown in the browser when it can, otherwise saved. Never kept by a cache. */
export function fileResponse(f: { name: string; contentType: string | null; size: number | null; body: ReadableStream<Uint8Array> }, download = false) {
  const show = opensInBrowser(f.contentType) && !download
  return new Response(f.body, {
    headers: {
      "Content-Type": f.contentType ?? "application/octet-stream",
      ...(f.size ? { "Content-Length": String(f.size) } : {}),
      "Content-Disposition": `${show ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())}`,
      "Cache-Control": "private, no-store",
    },
  })
}
