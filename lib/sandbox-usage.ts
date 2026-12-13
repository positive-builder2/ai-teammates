import "server-only"

import {
  DaytonaAuthenticationError,
  DaytonaError,
  DaytonaForbiddenError,
  DaytonaGoneError,
  DaytonaNotFoundError,
} from "@daytona/sdk"
import { setTimeout as delay } from "node:timers/promises"
import { FatalError } from "workflow"
import { start } from "workflow/api"
import { HookConflictError } from "workflow/errors"

import { sandboxSessionEnding } from "@/lib/billing"
import {
  botSandboxName,
  connectBotSandbox,
  isTransientSandboxError,
  stopBotSandbox,
} from "@/lib/daytona"
import {
  closeExpiredSandboxLease,
  reserveSandboxTime,
  UsageLimitError,
} from "@/lib/db/usage"
import type { UsagePeriod } from "@/lib/usage-period"
import { expireSandboxLease } from "@/workflows/sandbox-expiry"

export type SandboxUsage = {
  botId: string
  sandboxId: string
  period: UsagePeriod
}

export async function authorizeSandboxTime(
  period: UsagePeriod,
  botId: string,
  minimumSeconds: number
) {
  const sandbox = botSandboxName(botId)
  const reserve = () => reserveSandboxTime(period, sandbox, minimumSeconds + 10)
  let lease = await reserve()
  if (lease && "expiredLeaseId" in lease) {
    await closeExpiredSandboxLease(lease.expiredLeaseId, stopBotSandbox)
    lease = await reserve()
  }
  if (!lease || "expiredLeaseId" in lease) return null
  try {
    await start(expireSandboxLease, [lease.id, lease.expiresAt], {
      hook: { token: `sandbox-expiry:${lease.id}`, minRetention: "1 day" },
    })
  } catch (error) {
    if (!HookConflictError.is(error)) throw error
  }
  return lease.expiresAt - Date.now() >= minimumSeconds * 1000 ? lease : null
}

export async function connectMeteredSandbox(
  usage: SandboxUsage,
  timeout = 30,
  operationSeconds = 20
) {
  const connect = async (seconds: number) => {
    const lease = await authorizeSandboxTime(
      usage.period,
      usage.botId,
      seconds + operationSeconds
    )
    if (!lease) throw new FatalError(sandboxSessionEnding)
    return connectBotSandbox(usage.sandboxId, seconds)
  }

  try {
    return await retrySandboxRead(
      () => connect(timeout),
      () => connect(Math.min(timeout, 10))
    )
  } catch (error) {
    if (error instanceof UsageLimitError) throw new FatalError(error.message)
    if (FatalError.is(error)) throw error
    if (
      error instanceof DaytonaGoneError ||
      error instanceof DaytonaNotFoundError
    )
      throw new FatalError("The bot's sandbox no longer exists.")
    if (
      error instanceof DaytonaAuthenticationError ||
      error instanceof DaytonaForbiddenError
    )
      throw new FatalError("Daytona refused access to the bot's sandbox.")
    if (error instanceof DaytonaError) {
      console.error("Daytona sandbox connection failed", {
        name: error.name,
        status: error.statusCode,
        code: error.code,
      })
    }
    throw new FatalError("Could not connect to the bot's sandbox.")
  }
}

export async function retrySandboxRead<T>(
  run: () => Promise<T>,
  repeat = run
): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (!isTransientSandboxError(error)) throw error
    await delay(750)
    return repeat()
  }
}

export function sandboxToolFailure(error: unknown, message: string) {
  if (FatalError.is(error)) throw error
  if (error instanceof DaytonaNotFoundError) {
    return { error: "The requested sandbox resource was not found." }
  }
  return { error: message }
}
