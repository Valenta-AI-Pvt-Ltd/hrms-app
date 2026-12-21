// Pure rules and labels for the company file library. No database or server-only imports here, so
// this file is safe to import from client components and from tests.

export const FILE_SCOPES = ["MY", "TEAM", "ORG"] as const
export type FileScope = (typeof FILE_SCOPES)[number]
export const SCOPE_LABEL: Record<FileScope, { tab: string; title: string; about: string }> = {
  MY: { tab: "My files", title: "My files", about: "Your own documents, private to you." },
  TEAM: { tab: "Team", title: "Team", about: "Shared with your team." },
  ORG: { tab: "Organisation", title: "Organisation", about: "Company-wide documents, grouped so you can find them quickly." },
}

// The group headers an Organisation folder can sit under, in display order.
export const SECTIONS = ["Policies", "Holidays", "Brand & backgrounds", "Service lines & teams", "Other"] as const
export type Section = (typeof SECTIONS)[number]
export const sectionOf = (s: string | null | undefined): Section => (SECTIONS as readonly string[]).includes(s ?? "") ? (s as Section) : "Other"

export const VISIBILITY = ["EVERYONE", "MANAGERS", "HR", "TEAM"] as const
export type FileVisibility = (typeof VISIBILITY)[number]
export const VISIBILITY_LABEL: Record<FileVisibility, string> = {
  EVERYONE: "All employees",
  MANAGERS: "Managers and HR",
  HR: "HR only",
  TEAM: "A specific team",
}

export const UPLOADERS = ["HR_ADMINS", "MANAGERS", "EVERYONE"] as const
export type FileUploader = (typeof UPLOADERS)[number]
export const UPLOADER_LABEL: Record<FileUploader, string> = {
  HR_ADMINS: "HR admins",
  MANAGERS: "Managers and HR",
  EVERYONE: "Everyone who can see it",
}

export const TONES = ["slate", "teal", "violet", "amber", "grey"] as const
export type Tone = (typeof TONES)[number]
export const toneClass: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700",
  teal: "bg-teal-100 text-teal-700",
  violet: "bg-violet-100 text-violet-700",
  amber: "bg-amber-100 text-amber-800",
  grey: "bg-gray-100 text-gray-600",
}

// Only HR can create and manage Organisation folders; anyone manages their own My files.
export const isFileHr = (role: string) => ["SUPER_ADMIN", "HR_ADMIN", "HR_MANAGER"].includes(role)
export const isFileManager = (role: string) => isFileHr(role) || role === "MANAGER"

/** Can this person upload into a folder, given the folder's rule and whether it is their own? */
export function canUploadTo(role: string, uploader: FileUploader, scope: FileScope, isOwner: boolean): boolean {
  if (scope === "MY") return isOwner
  if (uploader === "EVERYONE") return true
  if (uploader === "MANAGERS") return isFileManager(role)
  return isFileHr(role)
}

/* ---------------- File kinds ---------------- */

export type FileKind = "PDF" | "DOC" | "XLS" | "PPT" | "IMG" | "FILE"
export function fileKind(contentType: string | null | undefined, name = ""): FileKind {
  const ct = contentType ?? ""
  const ext = name.split(".").pop()?.toLowerCase() ?? ""
  if (ct === "application/pdf" || ext === "pdf") return "PDF"
  if (ct.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) return "IMG"
  if (ct.includes("spreadsheet") || ["xls", "xlsx", "csv"].includes(ext)) return "XLS"
  if (ct.includes("presentation") || ["ppt", "pptx"].includes(ext)) return "PPT"
  if (ct.includes("word") || ct === "application/msword" || ["doc", "docx"].includes(ext)) return "DOC"
  return "FILE"
}
export const KIND_TONE: Record<FileKind, string> = {
  PDF: "bg-red-600", DOC: "bg-blue-600", XLS: "bg-emerald-600", PPT: "bg-orange-500", IMG: "bg-violet-600", FILE: "bg-gray-500",
}

/* ---------------- Numbers ---------------- */

export function fmtSize(bytes: number | null | undefined): string {
  if (!bytes) return "—"
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Read-receipt percentage for a file that requires acknowledgement. */
export function ackPercent(acks: number, eligible: number): number {
  if (eligible <= 0) return 0
  return Math.min(100, Math.round((acks / eligible) * 100))
}

/* ---------------- Add a folder ---------------- */

export type NewFolderInput = { name: string; description?: string | null; section?: string | null; scope?: FileScope; visibility?: FileVisibility; uploader?: FileUploader; tone?: string | null; badge?: string | null; team?: string | null }
export function validateFolder(v: NewFolderInput): { ok: true } | { problem: string } {
  if (!v.name?.trim()) return { problem: "Enter a folder name" }
  if (v.name.trim().length > 120) return { problem: "The name is too long" }
  return { ok: true }
}
