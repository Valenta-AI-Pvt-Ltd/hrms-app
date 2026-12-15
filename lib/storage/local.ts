import "server-only"
import { createReadStream } from "fs"
import { mkdir, rm, stat, writeFile } from "fs/promises"
import path from "path"
import { Readable } from "stream"
import type { FileStore } from "."

// For developers: files in a folder of the project that git ignores.
export function localStore(): FileStore {
  const root = path.resolve(/* turbopackIgnore: true */ process.env.DOCUMENT_LOCAL_DIR?.trim() || ".storage/documents")
  const fileFor = (key: string) => {
    const file = path.resolve(/* turbopackIgnore: true */ root, key)
    if (!file.startsWith(root + path.sep)) throw new Error("Outside the storage folder")
    return file
  }
  return {
    async put(key, data) {
      const file = fileFor(key)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, data)
    },
    async get(key) {
      const file = fileFor(key)
      const found = await stat(file).catch((e) => {
        if (e.code === "ENOENT") return null
        throw e
      })
      return found && (Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>)
    },
    async remove(key) {
      await rm(fileFor(key), { force: true })
    },
  }
}
