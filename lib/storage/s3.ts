import "server-only"
import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { setting, type FileStore } from "."

// The keys come from AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY, or from the role of the server.
// S3_ENDPOINT is only for services that work like S3, for example MinIO or Cloudflare R2.
export function s3Store(): FileStore {
  const Bucket = setting("S3_BUCKET")
  const endpoint = process.env.S3_ENDPOINT?.trim() || undefined
  const client = new S3Client({ region: setting("S3_REGION"), endpoint, forcePathStyle: !!endpoint })
  return {
    async put(Key, data, ContentType) {
      await client.send(new PutObjectCommand({ Bucket, Key, Body: data, ContentType }))
    },
    async get(Key) {
      try {
        const r = await client.send(new GetObjectCommand({ Bucket, Key }))
        return (r.Body?.transformToWebStream() as ReadableStream<Uint8Array>) ?? null
      } catch (e) {
        if (e instanceof NoSuchKey) return null
        throw e
      }
    },
    async remove(Key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }))
    },
  }
}
