import { describe, expect, it } from "vitest"
import { ackPercent, canUploadTo, fileKind, fmtSize, sectionOf, validateFolder } from "@/lib/files"

describe("file kinds", () => {
  it("reads the kind from content type or extension", () => {
    expect(fileKind("application/pdf")).toBe("PDF")
    expect(fileKind(null, "handbook.PDF")).toBe("PDF")
    expect(fileKind("image/png")).toBe("IMG")
    expect(fileKind("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe("DOC")
    // A spreadsheet can no longer be uploaded, so it has no special kind.
    expect(fileKind(null, "report.xlsx")).toBe("FILE")
    expect(fileKind(null, "notes.txt")).toBe("FILE")
  })
})

describe("sections", () => {
  it("keeps known sections and falls back to Other", () => {
    expect(sectionOf("Policies")).toBe("Policies")
    expect(sectionOf("Holidays")).toBe("Holidays")
    expect(sectionOf("Nonsense")).toBe("Other")
    expect(sectionOf(null)).toBe("Other")
  })
})

describe("upload permission", () => {
  it("lets only the owner upload to a My folder", () => {
    expect(canUploadTo("EMPLOYEE", "HR_ADMINS", "MY", true)).toBe(true)
    expect(canUploadTo("EMPLOYEE", "HR_ADMINS", "MY", false)).toBe(false)
  })
  it("honours the folder's uploader rule for Org folders", () => {
    expect(canUploadTo("EMPLOYEE", "HR_ADMINS", "ORG", false)).toBe(false)
    expect(canUploadTo("HR_ADMIN", "HR_ADMINS", "ORG", false)).toBe(true)
    expect(canUploadTo("MANAGER", "MANAGERS", "ORG", false)).toBe(true)
    expect(canUploadTo("EMPLOYEE", "EVERYONE", "ORG", false)).toBe(true)
  })
})

describe("ack percent", () => {
  it("is 0 when nobody is eligible and capped at 100", () => {
    expect(ackPercent(0, 0)).toBe(0)
    expect(ackPercent(5, 10)).toBe(50)
    expect(ackPercent(12, 10)).toBe(100)
  })
})

describe("size and folder validation", () => {
  it("formats sizes", () => {
    expect(fmtSize(0)).toBe("—")
    expect(fmtSize(900)).toBe("900 B")
    expect(fmtSize(2048)).toBe("2 KB")
    expect(fmtSize(2 * 1024 * 1024)).toBe("2.0 MB")
  })
  it("requires a folder name", () => {
    expect(validateFolder({ name: "" })).toEqual({ problem: "Enter a folder name" })
    expect(validateFolder({ name: "Policies" })).toEqual({ ok: true })
  })
})
