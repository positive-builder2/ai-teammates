import "server-only"

import { Daytona } from "@daytona/sdk"

const daytona = new Daytona()

export async function connectBotSandbox(sandboxId: string) {
  const sandbox = await daytona.v0.get(sandboxId)
  if (
    sandbox.state === "stopped" ||
    sandbox.state === "archived" ||
    sandbox.state === "paused"
  ) {
    await sandbox.start(30)
  } else if (sandbox.state !== "started") {
    await sandbox.waitUntilStarted(30)
  }

  return sandbox
}

function sandboxEndpoint() {
  const apiKey = process.env.DAYTONA_API_KEY
  if (!apiKey) throw new Error("DAYTONA_API_KEY is required.")

  const apiUrl = process.env.DAYTONA_API_URL || "https://app.daytona.io/api"
  return {
    url: `${apiUrl.replace(/\/+$/, "")}/sandbox`,
    headers: { Authorization: `Bearer ${apiKey}` },
  }
}

export async function createBotSandbox(botId: string): Promise<string> {
  const { url, headers } = sandboxEndpoint()
  const response = await fetch(url, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: `bot-${botId}`,
      autoDeleteInterval: -1,
    }),
    signal: AbortSignal.timeout(15_000),
  })

  if (!response.ok) {
    throw new Error(
      `Daytona sandbox creation failed (HTTP ${response.status}).`
    )
  }

  const sandbox = (await response.json()) as { id?: unknown } | null
  if (typeof sandbox?.id !== "string" || !sandbox.id) {
    throw new Error("Daytona sandbox creation returned no ID.")
  }

  return sandbox.id
}

export async function deleteBotSandbox(sandboxId: string): Promise<void> {
  const { url, headers } = sandboxEndpoint()
  const response = await fetch(`${url}/${encodeURIComponent(sandboxId)}`, {
    method: "DELETE",
    headers,
    signal: AbortSignal.timeout(15_000),
  })

  if (!response.ok && response.status !== 404) {
    throw new Error(
      `Daytona sandbox deletion failed (HTTP ${response.status}).`
    )
  }
}
