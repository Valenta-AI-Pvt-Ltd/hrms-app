// Which documents a profile has, and which files are accepted. No database access here.

import type { FormName } from "@/lib/related-forms"

export type DocumentType = {
  key: string
  label: string
  group: string
  form?: FormName // always attached to an entry of this form
  max?: number // files, when it is not MAX_FILES_PER_TYPE
}

const group = (name: string, types: [string, string][]): DocumentType[] => types.map(([key, label]) => ({ key, label, group: name }))

export const DOCUMENT_TYPES: DocumentType[] = [
  ...group("Payslips", [["payslip", "Last 3 months payslips"]]),
  ...group("On-boarding documents", [
    ["offer_letter", "Signed offer letter"],
    ["employee_declaration", "Employee declaration form"],
    ["appointment_letter", "Appointment letter"],
    ["relieving_letter", "Relieving or experience letter (India only)"],
    ["previous_payslip", "Previous employer latest payslip"],
    ["education", "Education qualifications"],
    ["cv", "CV"],
    ["employee_profile", "Employee profile"],
    ["it_asset_declaration", "IT asset declaration form"],
    ["wfh_declaration", "WFH - IT declaration form"],
    ["hipaa_certificate", "HIPAA training certificate"],
    ["security_certificate", "Security awareness training certificate"],
    ["medical_card", "Medical insurance card"],
    ["nda", "NDA"],
    ["employment_verification", "Employment verification form"],
  ]),
  ...group("Employee documents", [
    ["id_proof", "ID proof (Aadhaar card / national ID)"],
    ["pan_card", "PAN card (India only)"],
    ["branded_photo", "Valenta branded professional photo"],
  ]),
  ...group("Statutory documents", [
    ["epf_form_11", "EPF declaration (Form-11)"],
    ["pf_form_2", "PF opt-in (Form-2)"],
    ["gratuity_form_f", "Gratuity (Form-F)"],
  ]),
]
export const DOCUMENT_GROUPS = [...new Set(DOCUMENT_TYPES.map((t) => t.group))]

// Shown with the related forms, not in the list of documents
export const TRAINING_DOCUMENT: DocumentType = { key: "training_document", label: "Training document", group: "Related forms", max: 50 }
const FORM_FILES: DocumentType[] = [
  { key: "asset_agreement", label: "Signed agreement", group: "Related forms", form: "asset" },
  { key: "travel_receipt", label: "Receipt", group: "Related forms", form: "travelExpense" },
]
export const documentType = (key: string) => [...DOCUMENT_TYPES, TRAINING_DOCUMENT, ...FORM_FILES].find((t) => t.key === key)

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
export const MAX_FILES_PER_TYPE = 10
export const DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx"
export const WRONG_FILE = "Choose a PDF, JPG, PNG or Word file"
export const TOO_LARGE = "The file is larger than 10 MB"

const FORMATS: { extensions: string[]; contentType: string; starts: number[] }[] = [
  { extensions: ["pdf"], contentType: "application/pdf", starts: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { extensions: ["jpg", "jpeg"], contentType: "image/jpeg", starts: [0xff, 0xd8, 0xff] },
  { extensions: ["png"], contentType: "image/png", starts: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { extensions: ["doc"], contentType: "application/msword", starts: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] },
  {
    extensions: ["docx"],
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    starts: [0x50, 0x4b, 0x03, 0x04],
  },
]

/** The type by name AND by content, so a program renamed to .pdf is refused. Null: not accepted. */
export function contentTypeOf(name: string, data: Uint8Array): string | null {
  const ext = name.toLowerCase().split(".").pop() ?? ""
  const f = FORMATS.find((x) => x.extensions.includes(ext))
  if (!f || !f.starts.every((b, i) => data[i] === b)) return null
  // A .docx is a zip; any other zip is not a Word file
  if (ext === "docx" && !Buffer.from(data).includes("word/")) return null
  return f.contentType
}

/** A name that is safe to show, store and put in a download header. */
export function cleanFileName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? "").replace(/[\p{C}<>:"|?*]/gu, "").trim()
  const dot = base.lastIndexOf(".")
  const ext = dot > 0 ? base.slice(dot) : ""
  return (dot > 0 ? base.slice(0, dot) : base).slice(0, 120).trim() + ext.slice(0, 10) || "document"
}

/** Browsers can show these; Word files are downloaded. */
export const opensInBrowser = (contentType: string | null) => contentType === "application/pdf" || !!contentType?.startsWith("image/")

export const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)
