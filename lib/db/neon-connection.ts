import "server-only"

import { NeonDbError } from "@neondatabase/serverless"
import { DrizzleQueryError } from "drizzle-orm/errors"
import { setTimeout as delay } from "node:timers/promises"

function getNeonTransportError(error: unknown) {
  const cause = error instanceof DrizzleQueryError ? error.cause : error
  return cause instanceof NeonDbError ? cause.sourceError : undefined
}

export function isNeonConnectionError(error: unknown) {
  return getNeonTransportError(error) !== undefined
}

const transientCodes = new Set([
  "EAI_AGAIN",
  "ECONNRESET",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
])

export async function retryNeonRead<T>(read: () => PromiseLike<T>) {
  try {
    return await read()
  } catch (error) {
    const cause = getNeonTransportError(error)?.cause
    const code = (cause as NodeJS.ErrnoException | undefined)?.code
    if (!code || !transientCodes.has(code)) throw error
    await delay(250)
    return read()
  }
}
