import "server-only"

/**
 * Where documents are kept. The rest of the app uses only this file: it does not know whether a
 * file is on this computer, in S3 or in Azure. To add another place, write one more FileStore.
 *
 * DOCUMENT_STORAGE chooses where NEW files go: "local", "s3" or "azure". The place is part of each
 * saved reference ("s3:org/employee/id"), so files saved earlier still open after a change.
 */
export interface FileStore {
  put(key: string, data: Uint8Array, contentType: string): Promise<void>
  /** null when there is no such file */
  get(key: string): Promise<ReadableStream<Uint8Array> | null>
  /** Does nothing when there is no such file */
  remove(key: string): Promise<void>
}

/** The storage is not set up properly. The message is for the server log, not for people. */
export class StorageSetupError extends Error {}

export function setting(name: string): string {
  const v = process.env[name]?.trim()
  if (!v) throw new StorageSetupError(`${name} is not set`)
  return v
}

const PLACES: Record<string, () => Promise<FileStore>> = {
  local: async () => (await import("./local")).localStore(),
  s3: async () => (await import("./s3")).s3Store(),
  azure: async () => (await import("./azure")).azureStore(),
}

// One client for each place, kept for the next request
const stores = new Map<string, Promise<FileStore>>()
function store(place: string): Promise<FileStore> {
  if (!Object.hasOwn(PLACES, place)) return Promise.reject(new StorageSetupError(`DOCUMENT_STORAGE "${place}" is not local, s3 or azure`))
  let s = stores.get(place)
  if (!s) {
    s = PLACES[place]()
    stores.set(place, s)
    s.catch(() => stores.delete(place)) // try again next time
  }
  return s
}

// Local files disappear on most servers at the next deploy, so outside development it must be chosen
const chosen = () => process.env.DOCUMENT_STORAGE?.trim().toLowerCase() || (process.env.NODE_ENV === "production" ? "" : "local")

export async function storageReady(): Promise<boolean> {
  try {
    await store(chosen())
    return true
  } catch (e) {
    console.error("[storage]", e instanceof Error ? e.message : e)
    return false
  }
}

/** Saves a file and returns the reference to keep in the database. */
export async function saveFile(key: string, data: Uint8Array, contentType: string): Promise<string> {
  const place = chosen()
  await (await store(place)).put(key, data, contentType)
  return `${place}:${key}`
}

function split(ref: string) {
  const i = ref.indexOf(":")
  return { place: ref.slice(0, i), key: ref.slice(i + 1) }
}

export async function openFile(ref: string) {
  const { place, key } = split(ref)
  return (await store(place)).get(key)
}

export async function removeFile(ref: string) {
  const { place, key } = split(ref)
  await (await store(place)).remove(key)
}
