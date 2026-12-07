import { google } from "@ai-sdk/google"
import { WorkflowAgent, type ModelCallStreamPart } from "@ai-sdk/workflow"
import { getWorkflowMetadata, getWritable } from "workflow"

import {
  attachReplyRun,
  completeReply,
  endPendingReply,
  loadReplyContext,
} from "@/lib/db/chat-messages"

async function prepareReply(attemptId: number, runId: string) {
  "use step"

  const attempt = await attachReplyRun(attemptId, runId)
  if (attempt?.status !== "pending") return null
  return loadReplyContext(attempt.chatId, attempt.messageId)
}

async function saveReply(attemptId: number, text: string) {
  "use step"

  await completeReply(attemptId, text)
}

async function failReply(attemptId: number) {
  "use step"

  await endPendingReply(attemptId, "failed")
}

async function closeReplyStream(writable: WritableStream<ModelCallStreamPart>) {
  "use step"

  await writable.close()
}

export async function chatReply(attemptId: number) {
  "use workflow"

  const writable = getWritable<ModelCallStreamPart>()
  try {
    const { workflowRunId } = getWorkflowMetadata()
    const messages = await prepareReply(attemptId, workflowRunId)
    if (!messages) return

    const agent = new WorkflowAgent({ model: google("gemini-3.5-flash-lite") })
    const result = await agent.stream({
      messages,
      writable,
      preventClose: true,
    })
    const text = result.steps.at(-1)?.text
    if (!text?.trim() || "error" in result || result.finishReason === "error") {
      throw new Error("Gemini did not return a reply.")
    }

    await saveReply(attemptId, text)
  } catch (error) {
    await failReply(attemptId)
    throw error
  } finally {
    await closeReplyStream(writable)
  }
}
