import { tool } from "ai"
import { z } from "zod"

import { ensureBotDesktop, ensureComputerUse } from "@/lib/daytona"
import {
  connectMeteredSandbox,
  retrySandboxRead,
  sandboxToolFailure,
  type SandboxUsage,
} from "@/lib/sandbox-usage"

const coordinate = z.number().int().min(0).max(8192)
const point = { x: coordinate, y: coordinate }
const desktopInput = z.object({
  action: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("click"),
      ...point,
      button: z.enum(["left", "middle", "right"]).optional(),
    }),
    z.object({ type: z.literal("move"), ...point }),
    z.object({
      type: z.literal("scroll"),
      ...point,
      direction: z.enum(["up", "down", "left", "right"]),
      amount: z.number().int().min(1).max(20),
    }),
    z.object({ type: z.enum(["type", "text"]), text: z.string().max(4000) }),
    z.object({
      type: z.enum(["press", "key"]),
      key: z.string().min(1).max(32),
      modifiers: z
        .array(z.enum(["ctrl", "alt", "shift", "super"]))
        .max(4)
        .optional(),
    }),
  ]),
})

const path = z
  .string()
  .min(1)
  .max(500)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !value.includes("\0") &&
      !value.split("/").includes(".."),
    "Use a relative path in the sandbox workspace."
  )
const fileInput = z.object({
  action: z.discriminatedUnion("type", [
    z.object({ type: z.literal("list"), path }),
    z.object({ type: z.literal("read"), path }),
    z.object({
      type: z.literal("write"),
      path,
      content: z.string().max(16_000),
    }),
  ]),
})

const shellInput = z.object({
  command: z.enum(["pwd", "ls -la", "df -h .", "du -sh ."]),
})

async function operateDesktop(
  sandbox: SandboxUsage,
  { action }: z.infer<typeof desktopInput>
) {
  "use step"

  let desktop: Awaited<ReturnType<typeof ensureComputerUse>>
  try {
    desktop = await retrySandboxRead(async () =>
      ensureComputerUse(await connectMeteredSandbox(sandbox, 12), "xfce4")
    )
  } catch (error) {
    return sandboxToolFailure(error, "Could not prepare the sandbox desktop.")
  }

  const { mouse, keyboard } = desktop
  try {
    switch (action.type) {
      case "click":
        await mouse.click(action.x, action.y, action.button)
        break
      case "move":
        await mouse.move(action.x, action.y)
        break
      case "scroll":
        await mouse.scroll(action.x, action.y, action.direction, action.amount)
        break
      case "type":
      case "text":
        await keyboard.type(action.text)
        break
      case "key":
      case "press":
        await keyboard.press(action.key, action.modifiers)
        break
    }
    return { ok: true }
  } catch (error) {
    return sandboxToolFailure(
      error,
      "The desktop action may have been applied. Inspect the screen before deciding what to do next."
    )
  }
}
operateDesktop.maxRetries = 0

async function accessFiles(
  sandbox: SandboxUsage,
  { action }: z.infer<typeof fileInput>
) {
  "use step"

  if (action.type === "write") {
    const { fs } = await connectMeteredSandbox(sandbox)
    try {
      await fs.uploadFile(Buffer.from(action.content, "utf8"), action.path, 15)
      return { ok: true }
    } catch (error) {
      return sandboxToolFailure(
        error,
        "The file write may have succeeded. Read the file before trying again."
      )
    }
  }

  try {
    return await retrySandboxRead(async () => {
      const { fs } = await connectMeteredSandbox(sandbox)
      return readFiles(fs, action)
    })
  } catch (error) {
    return sandboxToolFailure(error, "Could not read the sandbox files.")
  }
}
accessFiles.maxRetries = 0

async function readFiles(
  fs: Awaited<ReturnType<typeof connectMeteredSandbox>>["fs"],
  action: Exclude<z.infer<typeof fileInput>["action"], { type: "write" }>
) {
  if (action.type === "list") {
    const entries = await fs.listFiles(action.path)
    return {
      entries: entries
        .slice(0, 200)
        .map(({ name, isDir, size }) => ({ name, isDir, size })),
      truncated: entries.length > 200,
    }
  }

  const details = await fs.getFileDetails(action.path)
  if (details.isDir || details.size > 32_000) {
    return { error: "Choose a text file of at most 32 KB." }
  }
  const stream = await fs.downloadFileStream(action.path, 15)
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of stream) {
    const bytes = Buffer.from(chunk)
    size += bytes.length
    if (size > 32_000) return { error: "Choose a text file of at most 32 KB." }
    chunks.push(bytes)
  }
  try {
    const data = Buffer.concat(chunks, size)
    return { content: new TextDecoder("utf-8", { fatal: true }).decode(data) }
  } catch {
    return { error: "Choose a UTF-8 text file." }
  }
}

async function runShellCommand(
  sandbox: SandboxUsage,
  { command }: z.infer<typeof shellInput>
) {
  "use step"

  try {
    return await retrySandboxRead(async () => {
      const { process } = await connectMeteredSandbox(sandbox)
      const result = await process.executeCommand(
        command,
        undefined,
        undefined,
        10
      )
      return {
        exitCode: result.exitCode,
        output: result.result.slice(0, 16_000),
      }
    })
  } catch (error) {
    return sandboxToolFailure(error, "Could not run the sandbox diagnostic.")
  }
}
runShellCommand.maxRetries = 0

const launchSearch = `
  set -e
  if [ -z "$DISPLAY" ]; then
    for socket in /tmp/.X11-unix/X*; do
      [ -S "$socket" ] || continue
      export DISPLAY=":\${socket##*X}"
      break
    done
  fi
  command -v chromium >/dev/null
  nohup chromium --no-first-run --no-default-browser-check --new-window "$SEARCH_URL" </dev/null >/dev/null 2>&1 &
  pid=$!
  sleep 2
  kill -0 "$pid" 2>/dev/null || wait "$pid"
`

async function captureScreen(sandbox: SandboxUsage, query?: string) {
  "use step"

  let launched = false
  try {
    const { connected, screenshot } = await retrySandboxRead(async () => {
      const connected = await connectMeteredSandbox(sandbox, 12, 45)
      const { screenshot } = await ensureBotDesktop(connected, "xfce4", 30)
      return { connected, screenshot }
    })
    if (query) {
      const url = new URL("https://www.google.com/search")
      url.searchParams.set("q", query)
      launched = true
      const result = await connected.process.executeCommand(
        launchSearch,
        undefined,
        { SEARCH_URL: url.href },
        6
      )
      if (result.exitCode !== 0)
        return {
          error: "Chromium could not open the search. Inspect the desktop.",
        }
    }
    const image = await retrySandboxRead(() =>
      screenshot.takeCompressed({
        format: "jpeg",
        quality: 65,
        showCursor: true,
      })
    )
    const base64 = image.screenshot?.replace(/^data:image\/jpeg;base64,/, "")
    if (!base64 || base64.length > 1_000_000)
      return {
        error: "Could not capture a screen image within the size limit.",
      }
    return { base64 }
  } catch (error) {
    return sandboxToolFailure(
      error,
      launched
        ? "The search may have opened. Inspect the desktop before trying again."
        : "Could not capture the sandbox screen."
    )
  }
}
captureScreen.maxRetries = 0

function screenOutput(output: Awaited<ReturnType<typeof captureScreen>>) {
  if (!("base64" in output))
    return { type: "text" as const, value: output.error }
  return {
    type: "content" as const,
    value: [
      {
        type: "file" as const,
        mediaType: "image/jpeg",
        data: { type: "data" as const, data: output.base64 },
      },
    ],
  }
}

export function createComputerTools(
  sandbox: SandboxUsage,
  showScreen: boolean
) {
  return {
    bash: tool({
      description:
        "Run a read-only shell diagnostic in the sandbox workspace. Supports pwd, ls -la, df -h ., and du -sh .",
      inputSchema: shellInput,
      execute: (input) => runShellCommand(sandbox, input),
    }),
    desktop: tool({
      description: `Click, move, scroll, type, or press a key in the bot's isolated desktop. To type text, set action.type to "type" and provide the characters in action.text. Observe the screen before choosing coordinates.`,
      inputSchema: desktopInput,
      execute: (input) => operateDesktop(sandbox, input),
    }),
    files: tool({
      description:
        "List a directory, read a UTF-8 text file, or write a UTF-8 text file using a relative path in the bot's sandbox. Use '.' to list the workspace.",
      inputSchema: fileInput,
      execute: (input) => accessFiles(sandbox, input),
    }),
    view_screen: tool({
      description:
        "Inspect the current desktop visually. The screenshot is for your own observation.",
      inputSchema: z.object({}),
      execute: () => captureScreen(sandbox),
      toModelOutput: ({ output }) => screenOutput(output),
    }),
    browser_search: tool({
      description:
        "Open a web search in Chromium on the live desktop and inspect the resulting screenshot. Supply search terms, without a URL.",
      inputSchema: z.object({ query: z.string().trim().min(1).max(500) }),
      execute: ({ query }) => captureScreen(sandbox, query),
      toModelOutput: ({ output }) => screenOutput(output),
    }),
    ...(showScreen && {
      show_screen: tool({
        description:
          "Capture the current desktop and share the screenshot in chat when the user explicitly requested to see it.",
        inputSchema: z.object({}),
        execute: () => captureScreen(sandbox),
        toModelOutput: ({ output }) => ({
          type: "text",
          value:
            "error" in output
              ? output.error
              : "The screenshot was shared in chat.",
        }),
      }),
    }),
  }
}
