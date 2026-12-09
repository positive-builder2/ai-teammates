import { tool } from "ai"
import { z } from "zod"

import { botMemoryFile } from "@/lib/daytona"
import {
  connectMeteredSandbox,
  retrySandboxRead,
  sandboxToolFailure,
  type SandboxUsage,
} from "@/lib/sandbox-usage"

const memoryStartupTimeout = 90

async function readMemory(sandbox: SandboxUsage, query?: string) {
  "use step"

  try {
    return await retrySandboxRead(async () => {
      const { process } = await connectMeteredSandbox(
        sandbox,
        memoryStartupTimeout
      )
      const result = await process.executeCommand(
        `if [ -f "${botMemoryFile}" ]; then
      if [ -n "$BOT_MEMORY_QUERY" ]; then
        grep -iF -- "$BOT_MEMORY_QUERY" "${botMemoryFile}" | tail -c 32000
      else
        tail -c 32000 -- "${botMemoryFile}"
      fi
    fi`,
        undefined,
        { BOT_MEMORY_QUERY: query ?? "" },
        10
      )
      if (result.exitCode !== 0) return { error: "Could not read bot memory." }
      return { content: result.result }
    })
  } catch (error) {
    return sandboxToolFailure(error, "Could not read bot memory.")
  }
}
readMemory.maxRetries = 0

const singleLine = z
  .string()
  .trim()
  .min(1)
  .regex(/^[^\r\n\0]+$/)
const memoryNote = z.object({ note: singleLine.max(1000) })

async function saveMemory(
  sandbox: SandboxUsage,
  { note }: z.infer<typeof memoryNote>
) {
  "use step"

  const { process } = await connectMeteredSandbox(sandbox, memoryStartupTimeout)
  // Serialize appends so overlapping saves preserve both notes.
  const result = await process
    .executeCommand(
      `(
      flock -x 9 || exit 1
      last_entry=$(tail -n 1 -- "${botMemoryFile}") || exit 1
      if [ "$last_entry" != "$BOT_MEMORY_ENTRY" ]; then
        printf '\\n%s\\n' "$BOT_MEMORY_ENTRY" >&9
      fi
    ) 9>>"${botMemoryFile}"`,
      undefined,
      { BOT_MEMORY_ENTRY: `- ${note}` },
      10
    )
    .catch(() => undefined)
  // A command that lost its response may have written the note.
  if (result?.exitCode !== 0)
    return { error: "Could not confirm the memory save." }
  return { ok: true }
}
saveMemory.maxRetries = 0

export function createMemoryTools(sandbox: SandboxUsage, canWrite: boolean) {
  return {
    read_memory: tool({
      description:
        "Read recent notes in this bot's MEMORY.md, or search the entire file for a keyword or phrase.",
      inputSchema: z.object({
        query: singleLine.max(200).optional(),
      }),
      execute: ({ query }) => readMemory(sandbox, query),
    }),
    ...(canWrite && {
      save_memory: tool({
        description:
          "Append a durable note from the owner's 1:1 chat to this bot's MEMORY.md.",
        inputSchema: memoryNote,
        execute: (input) => saveMemory(sandbox, input),
      }),
    }),
  }
}
