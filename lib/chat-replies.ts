import "server-only"

import {
  createModelCallToUIChunkTransform,
  type ModelCallStreamPart,
} from "@ai-sdk/workflow"
import { createUIMessageStreamResponse, type UIMessageChunk } from "ai"
import { getRun, start } from "workflow/api"
import {
  HookConflictError,
  WorkflowRunNotFoundError,
  WorkflowStartError,
} from "workflow/errors"

import { sandboxSessionEnding, usageLimitMessages } from "@/lib/billing"
import {
  attachReplyRun,
  endPendingReply,
  type ReplyAttempt,
} from "@/lib/db/chat-messages"
import { chatReply } from "@/workflows/chat-reply"

const replyError = "Gemini could not reply. Please try again."

export async function ensureReplyRun(attempt: ReplyAttempt, userId: string) {
  if (attempt.runId || attempt.status !== "pending") return attempt

  let runId: string
  try {
    const run = await start(chatReply, [attempt.id, userId], {
      hook: { token: `chat-reply:${attempt.id}`, minRetention: "1 day" },
    })
    runId = run.runId
  } catch (error) {
    if (HookConflictError.is(error) && error.conflictingRunId) {
      runId = error.conflictingRunId
    } else {
      // A later resume can safely repeat a start whose admission was uncertain.
      if (!WorkflowStartError.is(error)) {
        await endPendingReply(attempt.id, "failed", true)
      }
      throw error
    }
  }

  const attached = await attachReplyRun(attempt.id, runId)
  if (
    !attached ||
    attached.status === "stopped" ||
    attached.status === "failed"
  ) {
    await cancelReplyRun(runId)
  }
  return attached
}

export async function refreshReplyStatus(attempt: ReplyAttempt) {
  if (!attempt.runId || attempt.status !== "pending") return

  let status
  try {
    status = await getRun(attempt.runId).status
  } catch (error) {
    if (!WorkflowRunNotFoundError.is(error)) throw error
    // A just-admitted start can briefly lack a visible run record.
    if (Date.now() - attempt.createdAt.getTime() < 60_000) return
    status = "failed"
  }

  if (status === "failed" || status === "cancelled" || status === "completed") {
    await endPendingReply(
      attempt.id,
      status === "cancelled" ? "stopped" : "failed"
    )
  }
}

export async function cancelReplyRun(runId: string) {
  const run = getRun(runId)
  try {
    const status = await run.status
    if (status === "completed" || status === "failed" || status === "cancelled")
      return
  } catch (error) {
    if (!WorkflowRunNotFoundError.is(error)) throw error
  }
  await run.cancel()
}

export function replyStream(attempt: ReplyAttempt, startIndex = 0) {
  if (
    attempt.status === "failed" ||
    attempt.status === "stopped" ||
    !attempt.runId
  ) {
    return new Response(
      attempt.status === "stopped" ? "Reply stopped." : replyError,
      { status: 409 }
    )
  }

  const run = getRun<typeof chatReply>(attempt.runId)
  const stream = run.readable
    .pipeThrough(
      new TransformStream<ModelCallStreamPart, ModelCallStreamPart>({
        transform(part, controller) {
          // Preserve tool lifecycle and replay indexes while keeping internal results private.
          controller.enqueue(
            part.type === "tool-result" &&
              (part.toolName === "view_screen" ||
                (part.toolName === "browser_search" &&
                  part.output &&
                  typeof part.output === "object" &&
                  "base64" in part.output))
              ? { ...part, output: { inspected: true } }
              : part.type === "tool-result" &&
                  part.toolName === "read_memory" &&
                  part.output &&
                  typeof part.output === "object" &&
                  "content" in part.output
                ? { ...part, output: { read: true } }
                : part
          )
        },
      })
    )
    .pipeThrough(
      createModelCallToUIChunkTransform({
        uiStartIndex: startIndex,
        sendReasoning: false,
        onError: (error) => {
          if (typeof error === "string") {
            if (error.includes(sandboxSessionEnding))
              return sandboxSessionEnding
            if (error.includes(usageLimitMessages.sandbox_seconds))
              return usageLimitMessages.sandbox_seconds
          }
          return replyError
        },
      })
    )
    .pipeThrough(
      new TransformStream<UIMessageChunk, UIMessageChunk>({
        async transform(chunk, controller) {
          if (chunk.type === "start") {
            chunk = {
              ...chunk,
              messageId: `reply-${attempt.messageId}`,
              ...(attempt.botId && {
                messageMetadata: { botId: attempt.botId },
              }),
            }
          }
          if (chunk.type === "finish") {
            try {
              await run.returnValue
            } catch {
              chunk = { type: "error", errorText: replyError }
            }
          }
          controller.enqueue(chunk)
        },
      })
    )

  return createUIMessageStreamResponse({
    stream,
    headers: { "x-workflow-run-id": attempt.runId },
  })
}
