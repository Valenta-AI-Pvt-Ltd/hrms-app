/** Postgres can reject one of two simultaneous writes (P2034). Tries again, up to three times in all. */
export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let left = 2; ; left--) {
    try {
      return await fn()
    } catch (e) {
      if (left === 0 || (e as { code?: string })?.code !== "P2034") throw e
    }
  }
}
