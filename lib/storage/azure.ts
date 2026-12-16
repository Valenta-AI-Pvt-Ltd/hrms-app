import "server-only"
import { BlobServiceClient, RestError } from "@azure/storage-blob"
import { Readable } from "stream"
import { setting, type FileStore } from "."

export function azureStore(): FileStore {
  const container = BlobServiceClient.fromConnectionString(setting("AZURE_STORAGE_CONNECTION_STRING")).getContainerClient(
    setting("AZURE_STORAGE_CONTAINER")
  )
  return {
    async put(key, data, blobContentType) {
      await container.getBlockBlobClient(key).uploadData(data, { blobHTTPHeaders: { blobContentType } })
    },
    async get(key) {
      try {
        const r = await container.getBlobClient(key).download()
        return r.readableStreamBody ? (Readable.toWeb(r.readableStreamBody as Readable) as ReadableStream<Uint8Array>) : null
      } catch (e) {
        if (e instanceof RestError && e.code === "BlobNotFound") return null
        throw e
      }
    },
    async remove(key) {
      await container.getBlobClient(key).deleteIfExists()
    },
  }
}
