const TRIES = 6

/**
 * Postgres can reject a write that clashes with others sent at the same moment (P2034), even when
 * they are for different people: it guards whole ranges of a table, not single rows. Tries again,
 * up to 6 times in all, after a short random wait that grows, so the requests stop clashing.
 */
export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn()
    } catch (e) {
      if (attempt >= TRIES || (e as { code?: string })?.code !== "P2034") throw e
      await new Promise((done) => setTimeout(done, attempt * 25 + Math.random() * attempt * 50))
    }
  }
}
