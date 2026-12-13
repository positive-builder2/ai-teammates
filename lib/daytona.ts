import "server-only"

import {
  Daytona,
  DaytonaConflictError,
  DaytonaConnectionError,
  DaytonaError,
  DaytonaGoneError,
  DaytonaNotFoundError,
  DaytonaTimeoutError,
} from "@daytona/sdk"
import { setTimeout as delay } from "node:timers/promises"

import { sandboxLeaseSeconds } from "@/lib/billing"

const daytona = new Daytona()
export const botMemoryFile = "MEMORY.md"
const noVncPort = 6080
const sandboxAutoStopMinutes = Math.ceil(sandboxLeaseSeconds / 60)
export const botSandboxName = (botId: string) => `bot-${botId}`
export const botSandboxStartupSeconds = 75
const desktopConnectionTimeout = 30
const browserSetupTimeout = 60
export const botDesktopStartupSeconds =
  desktopConnectionTimeout + browserSetupTimeout + 15

const prepareDesktopBrowser = String.raw`
  set -eu
  command -v chromium >/dev/null || exit 0
  helper=/usr/lib/chromium/chrome-sandbox
  [ -u "$helper" ] && exit 0

  # Concurrent desktop requests must share one package install.
  flock -w 55 /tmp/bot-desktop-browser.lock sh -ec '
    [ -u /usr/lib/chromium/chrome-sandbox ] && exit 0
    sudo -n apt-get -o Acquire::Retries=1 -o Acquire::http::Timeout=10 update -qq
    sudo -n env DEBIAN_FRONTEND=noninteractive apt-get \
      -o Acquire::Retries=1 -o Acquire::http::Timeout=10 \
      install -y --no-install-recommends chromium-sandbox
    test -u /usr/lib/chromium/chrome-sandbox
  '
`

export function isTransientSandboxError(error: unknown) {
  return (
    error instanceof DaytonaConnectionError ||
    error instanceof DaytonaTimeoutError ||
    (error instanceof DaytonaError &&
      [408, 429, 500, 502, 503, 504].includes(error.statusCode ?? 0))
  )
}

export async function ensureBotDesktop(
  sandbox: Awaited<ReturnType<typeof connectBotSandbox>>,
  process: "xfce4" | "novnc",
  timeout = browserSetupTimeout
) {
  const setup = await sandbox.process.executeCommand(
    prepareDesktopBrowser,
    undefined,
    undefined,
    timeout
  )
  if (setup.exitCode !== 0) {
    console.error("Could not prepare the Daytona desktop browser", {
      exitCode: setup.exitCode,
    })
    throw new Error("Could not prepare the sandbox browser.")
  }

  return ensureComputerUse(sandbox, process)
}

export async function ensureComputerUse(
  sandbox: Awaited<ReturnType<typeof connectBotSandbox>>,
  process: "xfce4" | "novnc"
) {
  const { computerUse } = sandbox
  if ((await computerUse.getProcessStatus(process)).running) return computerUse
  await computerUse.start()
  for (let attempt = 0; attempt < 5; attempt++) {
    if ((await computerUse.getProcessStatus(process)).running)
      return computerUse
    await delay(500)
  }
  throw new DaytonaTimeoutError("The sandbox desktop did not become ready.")
}

export async function getBotDesktop(
  sandboxId: string,
  expiresAt: number,
  watch = false
) {
  try {
    const sandbox = watch
      ? await daytona.v0.get(sandboxId)
      : await connectBotSandbox(sandboxId, desktopConnectionTimeout)
    if (watch) {
      if (sandbox.state === "destroyed" || sandbox.state === "destroying")
        return { status: "missing" } as const
      if (sandbox.state !== "started") return { status: "waiting" } as const
      try {
        if (!(await sandbox.computerUse.getProcessStatus("novnc")).running)
          return { status: "waiting" } as const
      } catch (error) {
        if (
          error instanceof DaytonaNotFoundError ||
          isTransientSandboxError(error)
        )
          return { status: "waiting" } as const
        throw error
      }
    } else {
      switch (sandbox.state) {
        case "destroyed":
        case "destroying":
          return { status: "missing" } as const
        case "stopped":
        case "stopping":
        case "archived":
        case "archiving":
        case "paused":
        case "pausing":
          return { status: "stopped" } as const
        case "started":
          break
        default:
          return { status: "disconnected" } as const
      }
      await ensureBotDesktop(sandbox, "novnc")
    }

    const seconds = Math.floor((expiresAt - Date.now()) / 1000)
    if (seconds <= 0) return { status: watch ? "waiting" : "stopped" } as const
    const preview = await sandbox.getSignedPreviewUrl(noVncPort, seconds)
    const url = new URL(preview.url)
    url.pathname = "/websockify"
    url.protocol = "wss:"
    return { status: "ready", url: url.href, expiresAt } as const
  } catch (error) {
    if (
      error instanceof DaytonaNotFoundError ||
      error instanceof DaytonaGoneError
    ) {
      return { status: "missing" } as const
    }
    if (watch && isTransientSandboxError(error))
      return { status: "waiting" } as const
    return { status: "disconnected" } as const
  }
}

export async function connectBotSandbox(sandboxId: string, timeout = 30) {
  let sandbox = await daytona.v0.get(sandboxId)
  const deadline = Date.now() + timeout * 1000
  function remainingSeconds() {
    const remaining = (deadline - Date.now()) / 1000
    if (remaining <= 0)
      throw new DaytonaTimeoutError("Timed out connecting to the sandbox.")
    return remaining
  }

  if (sandbox.state === "stopping") {
    await sandbox.waitUntilStopped(remainingSeconds())
    await sandbox.refreshData()
  }
  if (sandbox.state === "destroyed" || sandbox.state === "destroying") {
    throw new DaytonaGoneError("The bot's sandbox has been removed.")
  }
  if (sandbox.state === "error" && sandbox.recoverable) {
    await sandbox.recover(remainingSeconds())
  } else if (
    sandbox.state === "stopped" ||
    sandbox.state === "archived" ||
    sandbox.state === "paused"
  ) {
    try {
      await sandbox.start(remainingSeconds())
    } catch (error) {
      if (!(error instanceof DaytonaConflictError)) throw error
      // Another authorized request may have won the race to start it.
      sandbox = await daytona.v0.get(sandboxId)
      if (
        sandbox.state !== "started" &&
        sandbox.state !== "starting" &&
        sandbox.state !== "restoring" &&
        sandbox.state !== "resuming"
      )
        throw error
    }
  }

  if (sandbox.state !== "started")
    await sandbox.waitUntilStarted(remainingSeconds())

  if (sandbox.autoStopInterval !== sandboxAutoStopMinutes) {
    try {
      await sandbox.setAutostopInterval(sandboxAutoStopMinutes)
    } catch (error) {
      if (!(error instanceof DaytonaError)) throw error
      console.warn("Could not update the sandbox idle timeout", {
        status: error.statusCode,
      })
    }
  }

  try {
    await sandbox.refreshActivity()
  } catch (error) {
    if (!(error instanceof DaytonaError)) throw error
    console.warn("Could not refresh sandbox activity", {
      status: error.statusCode,
    })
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
  const sandbox = await daytona.v0.create(
    {
      name: botSandboxName(botId),
      autoStopInterval: sandboxAutoStopMinutes,
      autoDeleteInterval: -1,
    },
    { timeout: botSandboxStartupSeconds }
  )

  try {
    await sandbox.fs.uploadFile(Buffer.alloc(0), botMemoryFile, 15)
  } catch (error) {
    try {
      await deleteBotSandbox(sandbox.id)
    } catch (cleanupError) {
      console.error(
        "Could not clean up uninitialized sandbox",
        sandbox.id,
        cleanupError
      )
    }
    throw error
  }

  return sandbox.id
}

export async function stopBotSandbox(sandboxRef: string) {
  try {
    const sandbox = await daytona.v0.get(sandboxRef)
    switch (sandbox.state) {
      case "stopped":
      case "archived":
      case "paused":
      case "destroying":
      case "destroyed":
        return
      case "stopping":
        await sandbox.waitUntilStopped(30)
        return
      default:
        await sandbox.stop(30, true)
    }
  } catch (error) {
    if (
      error instanceof DaytonaNotFoundError ||
      error instanceof DaytonaGoneError
    )
      return
    throw error
  }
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
