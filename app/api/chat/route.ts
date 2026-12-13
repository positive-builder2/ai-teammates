import { auth } from "@clerk/nextjs/server"
import { z } from "zod"

import {
  paidPlan,
  paidPlanRequired,
  paidPlanRequiredStatus,
} from "@/lib/billing"
import {
  chatMessageMetadataSchema,
  chatMessageSchema,
  chatMessagesFromTurns,
  type ActiveReplyConflict,
} from "@/lib/chat-message"
import {
  ensureReplyRun,
  refreshReplyStatus,
  replyStream,
} from "@/lib/chat-replies"
import {
  findReplyAttempt,
  ownedChatTurnsQuery,
  retryUserTurn,
  saveUserTurn,
} from "@/lib/db/chat-messages"
import { getChatReplyAdmission } from "@/queries/chats"

const chatIdSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[\w-]+$/)
const requestSchema = z.discriminatedUnion("trigger", [
  chatMessageSchema.extend({
    trigger: z.literal("submit-message"),
    chatId: chatIdSchema,
    messageId: z.uuid(),
    metadata: chatMessageMetadataSchema.optional(),
  }),
  z.object({
    trigger: z.literal("regenerate-message"),
    chatId: chatIdSchema,
    messageId: z.uuid(),
    requestId: z.uuid(),
  }),
])

export async function POST(request: Request) {
  const { userId, has } = await auth()
  if (!userId) return new Response("Sign in to use chat.", { status: 401 })
  if (!has({ plan: paidPlan }))
    return new Response(paidPlanRequired, { status: paidPlanRequiredStatus })

  const result = requestSchema.safeParse(await request.json().catch(() => null))
  if (!result.success)
    return new Response("Invalid chat message.", { status: 400 })

  const input = result.data
  const { chatId, messageId } = input
  const requestId =
    input.trigger === "regenerate-message" ? input.requestId : messageId
  const recipientId =
    input.trigger === "submit-message" ? input.metadata?.botId : undefined
  const admission = await getChatReplyAdmission(
    chatId,
    userId,
    requestId,
    recipientId
  )
  const { chat, pending } = admission
  if (!chat) return new Response(null, { status: 404 })

  const botId = chat.kind === "group" ? recipientId : undefined
  if (
    chat.kind === "group" &&
    input.trigger === "submit-message" &&
    !chat.hasRecipient
  ) {
    return new Response("Choose a bot from this group.", { status: 400 })
  }

  let attempt = admission.attempt

  if (!attempt) {
    if (pending) await refreshReplyStatus(pending)
    try {
      if (input.trigger === "submit-message") {
        attempt = await saveUserTurn(chatId, messageId, input.text, botId)
      } else {
        await retryUserTurn(chatId, messageId, requestId)
      }
    } catch (error) {
      // The unique constraints arbitrate concurrent submissions, including
      // requests that passed the existence check at the same time.
      const databaseError = error as {
        cause?: { code?: string }
        code?: string
      }
      if ((databaseError.cause?.code ?? databaseError.code) !== "23505")
        throw error
    }
    attempt ??= await findReplyAttempt(chatId, requestId)
  }

  if (!attempt || attempt.messageId !== messageId) {
    const turns = await ownedChatTurnsQuery(chatId, userId)
    const pendingAttempt = turns.at(-1)?.attempt
    if (pendingAttempt?.status === "pending") {
      return Response.json(
        {
          code: "active-reply",
          requestId: pendingAttempt.requestId,
          messages: chatMessagesFromTurns(turns),
        } satisfies ActiveReplyConflict,
        { status: 409, headers: { "Cache-Control": "no-store" } }
      )
    }
    return new Response(
      input.trigger === "regenerate-message"
        ? "This turn can no longer be retried."
        : "Could not send this message. Please try again.",
      { status: 409 }
    )
  }

  try {
    const attached = await ensureReplyRun(attempt, userId)
    if (attached) return replyStream(attached)
  } catch (error) {
    console.error("Could not start chat reply", error)
  }
  return new Response("Could not start the reply. Please try again.", {
    status: 503,
  })
}
