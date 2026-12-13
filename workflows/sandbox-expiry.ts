import { RetryableError, sleep } from "workflow"

import { stopBotSandbox } from "@/lib/daytona"
import { closeExpiredSandboxLease } from "@/lib/db/usage"

async function stopExpiredSandbox(leaseId: string) {
  "use step"

  try {
    return await closeExpiredSandboxLease(leaseId, stopBotSandbox)
  } catch {
    throw new RetryableError("Could not close the expired sandbox session", {
      retryAfter: "30s",
    })
  }
}
stopExpiredSandbox.maxRetries = 100

export async function expireSandboxLease(leaseId: string, expiresAt: number) {
  "use workflow"

  // The stop step checks the persisted deadline, including for old runs
  // with an invalid deadline argument.
  const deadline = new Date(expiresAt)
  if (Number.isFinite(deadline.getTime())) await sleep(deadline)
  let remaining = await stopExpiredSandbox(leaseId)
  while (remaining > 0) {
    await sleep(new Date(Date.now() + remaining))
    remaining = await stopExpiredSandbox(leaseId)
  }
}
