import { tool } from "ai"
import { z } from "zod"

import { connectBotSandbox } from "@/lib/daytona"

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
    z.object({ type: z.literal("type"), text: z.string().max(4000) }),
    z.object({
      type: z.literal("press"),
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

async function getDesktop(sandboxId: string) {
  const { computerUse } = await connectBotSandbox(sandboxId)
  const display = await computerUse.getProcessStatus("xfce4")
  if (!display.running) await computerUse.start()
  return computerUse
}

async function operateDesktop(
  sandboxId: string,
  { action }: z.infer<typeof desktopInput>
) {
  "use step"

  const { mouse, keyboard } = await getDesktop(sandboxId)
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
      await keyboard.type(action.text)
      break
    case "press":
      await keyboard.press(action.key, action.modifiers)
      break
  }
  return { ok: true }
}
operateDesktop.maxRetries = 0

async function accessFiles(
  sandboxId: string,
  { action }: z.infer<typeof fileInput>
) {
  "use step"

  const { fs } = await connectBotSandbox(sandboxId)
  if (action.type === "list") {
    const entries = await fs.listFiles(action.path)
    return {
      entries: entries
        .slice(0, 200)
        .map(({ name, isDir, size }) => ({ name, isDir, size })),
      truncated: entries.length > 200,
    }
  }

  if (action.type === "write") {
    await fs.uploadFile(Buffer.from(action.content, "utf8"), action.path, 15)
    return { ok: true }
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
accessFiles.maxRetries = 0

async function runShellCommand(
  sandboxId: string,
  { command }: z.infer<typeof shellInput>
) {
  "use step"

  const sandbox = await connectBotSandbox(sandboxId)
  const result = await sandbox.process.executeCommand(
    command,
    undefined,
    undefined,
    10
  )
  return { exitCode: result.exitCode, output: result.result.slice(0, 16_000) }
}

async function captureScreen(sandboxId: string) {
  "use step"

  const { screenshot } = await getDesktop(sandboxId)
  const image = await screenshot.takeCompressed({
    format: "jpeg",
    quality: 65,
    showCursor: true,
  })
  const base64 = image.screenshot?.replace(/^data:image\/jpeg;base64,/, "")
  if (!base64 || base64.length > 1_000_000) {
    throw new Error("Could not capture a screen image within the size limit.")
  }
  return { base64 }
}

export function createComputerTools(sandboxId: string, showScreen: boolean) {
  return {
    bash: tool({
      description:
        "Run a read-only shell diagnostic in the sandbox workspace. Supports pwd, ls -la, df -h ., and du -sh .",
      inputSchema: shellInput,
      execute: (input) => runShellCommand(sandboxId, input),
    }),
    desktop: tool({
      description:
        "Click, move, scroll, type, or press a key in the bot's isolated desktop. Observe the screen before choosing coordinates.",
      inputSchema: desktopInput,
      execute: (input) => operateDesktop(sandboxId, input),
    }),
    files: tool({
      description:
        "List a directory, read a UTF-8 text file, or write a UTF-8 text file using a relative path in the bot's sandbox. Use '.' to list the workspace.",
      inputSchema: fileInput,
      execute: (input) => accessFiles(sandboxId, input),
    }),
    view_screen: tool({
      description:
        "Inspect the current desktop visually. The screenshot is for your own observation.",
      inputSchema: z.object({}),
      execute: () => captureScreen(sandboxId),
      toModelOutput: ({ output }) => ({
        type: "content",
        value: [
          {
            type: "file",
            mediaType: "image/jpeg",
            data: { type: "data", data: output.base64 },
          },
        ],
      }),
    }),
    ...(showScreen && {
      show_screen: tool({
        description:
          "Capture the current desktop and share the screenshot in chat when the user explicitly requested to see it.",
        inputSchema: z.object({}),
        execute: () => captureScreen(sandboxId),
        toModelOutput: () => ({
          type: "text",
          value: "The screenshot was shared in chat.",
        }),
      }),
    }),
  }
}
