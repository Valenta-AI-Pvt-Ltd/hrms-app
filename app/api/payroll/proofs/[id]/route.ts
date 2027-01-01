import { requireActor } from "@/lib/access"
import { MAX_DOCUMENT_BYTES, TOO_LARGE } from "@/lib/document-types"
import { fileResponse } from "@/lib/file-response"
import { allowCall } from "@/lib/rate-limit"
import { removeFile } from "@/lib/storage"
import { addProof, openProof, removeProof } from "@/server/payroll/declarations"
import { payrollRoute } from "@/server/payroll/guard"

export const runtime = "nodejs"

type Params = { params: Promise<{ id: string }> }
const say = (message: string, status = 200) => Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } })
/** Only our own pages may change something. */
const foreign = (req: Request) => { const from = req.headers.get("sec-fetch-site"); return !!from && from !== "same-origin" }
const drop = (ref: string) => removeFile(ref).catch(() => console.error("[payroll] a removed proof is still in the storage"))

/** Opens a proof. The id is the one of the file. */
export async function GET(req: Request, { params }: Params) {
  const { id } = await params
  return payrollRoute(req, "openProof", async (c, url) => fileResponse(await openProof(c, id), url.searchParams.has("download")), 20_000)
}

/** Adds a proof. The id is the one of the entry in the declaration. */
export async function POST(req: Request, { params }: Params) {
  if (foreign(req)) return say("Not allowed", 403)
  if (Number(req.headers.get("content-length") ?? 0) > MAX_DOCUMENT_BYTES + 100_000) return say(TOO_LARGE, 413)
  const { id } = await params
  // The file is read before the transaction, so a slow upload does not hold a connection. Not for strangers, and not without end.
  try {
    const { userId } = await requireActor(new URL(req.url).searchParams.get("orgSlug") ?? undefined)
    if (!allowCall(`payroll-upload:${userId}`, 60, 60 * 60 * 1000)) return say("Too many uploads. Try again later.", 429)
  } catch { return say("You do not have permission to do this", 403) }
  const file = (await req.formData().catch(() => null))?.get("file")
  if (!(file instanceof File)) return say("Choose a file", 400)
  if (file.size > MAX_DOCUMENT_BYTES) return say(TOO_LARGE, 413)
  const data = new Uint8Array(await file.arrayBuffer())
  let ref = ""
  const res = await payrollRoute(req, "uploadProof", async (c) => { await addProof(c, { itemId: id, name: file.name, data }, (r) => { ref = r }); return say("Proof saved") }, 30_000)
  if (!res.ok && ref) await drop(ref) // the change was undone
  return res
}

export async function DELETE(req: Request, { params }: Params) {
  if (foreign(req)) return say("Not allowed", 403)
  const { id } = await params
  let ref = ""
  const res = await payrollRoute(req, "uploadProof", async (c) => { ref = await removeProof(c, id); return say("Proof removed") })
  if (res.ok && ref) await drop(ref)
  return res
}
