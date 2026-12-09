import { RetryableError, sleep } from "workflow"

import { stopBotSandbox } from "@/lib/daytona"
import { closeSandboxLease, getOpenSandboxLease } from "@/lib/db/usage"

async function stopExpiredSandbox(leaseId: string) {
  "use step"

  const lease = await getOpenSandboxLease(leaseId)
  if (!lease?.resource || !lease.expiresAt) return
  const remaining = lease.expiresAt.getTime() - Date.now()
  if (remaining > 0)
    throw new RetryableError("Sandbox session is still active", {
      retryAfter: remaining,
    })
  try {
    await stopBotSandbox(lease.resource)
  } catch {
    throw new RetryableError("Daytona could not stop the expired sandbox", {
      retryAfter: "30s",
    })
  }
  await closeSandboxLease(leaseId)
}
stopExpiredSandbox.maxRetries = 100

export async function expireSandboxLease(leaseId: string, expiresAt: number) {
  "use workflow"

  await sleep(new Date(expiresAt))
  await stopExpiredSandbox(leaseId)
}
