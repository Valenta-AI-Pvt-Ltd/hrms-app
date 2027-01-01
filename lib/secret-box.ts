import "server-only"
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "crypto"

// Encrypts text before it goes into the database (AES-256-GCM). The key is only in the
// environment, so a copy of the database alone does not show the values.

/** The key is missing, wrong, or the stored text was changed. */
export class SecretBoxError extends Error {}

function key(): Buffer {
  const k = Buffer.from(process.env.PROFILE_ENCRYPTION_KEY ?? "", "base64")
  if (k.length !== 32) throw new SecretBoxError("PROFILE_ENCRYPTION_KEY must be 32 bytes in base64")
  return k
}

export function secretBoxReady() {
  try {
    return key().length === 32
  } catch {
    return false
  }
}

/** context ties the text to one record: copied to another record it cannot be opened. */
export function seal(text: string, context: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(context))
  const data = Buffer.concat([c.update(text, "utf8"), c.final()])
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), data.toString("base64")].join(".")
}

export function unseal(sealed: string, context: string): string {
  const k = key()
  const [version, iv, tag, data] = sealed.split(".")
  if (version !== "v1" || !iv || !tag || data === undefined) throw new SecretBoxError("Unknown format")
  try {
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"), { authTagLength: 16 })
      .setAAD(Buffer.from(context))
      .setAuthTag(Buffer.from(tag, "base64"))
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8")
  } catch {
    throw new SecretBoxError("Could not be opened: wrong key, or the text was changed")
  }
}

/** Shows whether a secret text changed, without showing the text. The key makes guessing from a database copy impossible. */
export const fingerprint = (text: string): string => createHmac("sha256", key()).update(text).digest("hex")
