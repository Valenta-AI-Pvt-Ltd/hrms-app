import { describe, expect, it } from "vitest"
import { cleanFileName, contentTypeOf, DOCUMENT_TYPES } from "./document-types"

const bytes = (...parts: (string | number[])[]) => new Uint8Array(Buffer.concat(parts.map((p) => Buffer.from(p as string))))

describe("documents", () => {
  it("has no type twice", () => expect(new Set(DOCUMENT_TYPES.map((t) => t.key)).size).toBe(DOCUMENT_TYPES.length))

  it("goes by name and content together", () => {
    expect(contentTypeOf("a.PDF", bytes("%PDF-1.7"))).toBe("application/pdf")
    expect(contentTypeOf("a.docx", bytes("PK", [3, 4], "...word/document.xml"))).toMatch(/wordprocessingml/)
    for (const [name, data] of [
      ["a.pdf", bytes("MZ program")],
      ["a.exe", bytes("%PDF-1.7")],
      ["a.docx", bytes("PK", [3, 4], "any other zip")],
      ["a.docm", bytes("PK", [3, 4], "word/vbaProject.bin")],
      ["a.svg", bytes("<svg onload=alert(1)>")],
      ["pdf", bytes("")],
    ] as const)
      expect(contentTypeOf(name, data), name).toBeNull()
  })

  it("cleans names", () => {
    expect(cleanFileName("C:\\fake\\my file.pdf")).toBe("my file.pdf")
    expect(cleanFileName("../../etc/a\r\nb\".pdf")).toBe("ab.pdf")
    expect(cleanFileName("पहचान.pdf")).toBe("पहचान.pdf")
    expect(cleanFileName("x".repeat(300) + ".pdf").length).toBeLessThan(130)
    expect(cleanFileName("///")).toBe("document")
  })
})
