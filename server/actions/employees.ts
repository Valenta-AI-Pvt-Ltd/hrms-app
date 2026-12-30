"use server"

import { z } from "zod"
import { revalidatePath } from "next/cache"
import { unscopedPrisma } from "@/lib/prisma"
import { requireActor } from "@/lib/access"
import { ImportError, importRows, MAX_ROWS, type BatchResult, type NewEmployee } from "@/server/employees/import"

export type { BatchResult, NewEmployee }

function failure(e: unknown): BatchResult {
  if (e instanceof ImportError) return { ok: false, message: e.message, okRows: 0, errors: [] }
  if (e instanceof Error && ["Not signed in", "Not allowed", "Not found"].includes(e.message))
    return { ok: false, message: "You do not have permission to do this", okRows: 0, errors: [] }
  console.error("[employees]", e) // the real error stays in the server log
  return { ok: false, message: "Something went wrong. Please try again.", okRows: 0, errors: [] }
}

async function requireAdmin(orgSlug: string) {
  const actor = await requireActor(orgSlug, ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"])
  const org = await unscopedPrisma.organization.findUnique({ where: { id: actor.orgId } })
  if (!org) throw new Error("Not found")
  return org
}

const runBatch = async (orgSlug: string, input: unknown[], dryRun: boolean) => importRows((await requireAdmin(orgSlug)).id, input, dryRun)

export async function addEmployee(orgSlug: string, data: NewEmployee): Promise<BatchResult> {
  try {
    const res = await runBatch(orgSlug, [data], false)
    if (res.okRows === 0)
      return { ok: false, message: res.errors[0]?.message ?? "Nothing to add", okRows: 0, errors: res.errors }
    revalidatePath(`/${orgSlug}/people`, "layout")
    return res
  } catch (e) {
    return failure(e)
  }
}

export async function importEmployees(
  orgSlug: string,
  rows: NewEmployee[],
  dryRun: boolean
): Promise<BatchResult> {
  try {
    const list = z.array(z.unknown()).safeParse(rows)
    if (!list.success) return failure(new ImportError("The file could not be read"))
    if (list.data.length > MAX_ROWS)
      return failure(new ImportError(`Maximum ${MAX_ROWS} rows per file`))

    // Anything other than an explicit false is treated as a dry run
    const dry = dryRun !== false
    const res = await runBatch(orgSlug, list.data, dry)
    if (!dry && res.okRows > 0) revalidatePath(`/${orgSlug}/people`, "layout")
    return res
  } catch (e) {
    return failure(e)
  }
}