import { auth } from "@clerk/nextjs/server"
import { z } from "zod"

import { chatMessageSchema } from "@/lib/chat-message"
import {
  ensureReplyRun,
  refreshReplyStatus,
  replyStream,
} from "@/lib/chat-replies"
import {
  findPendingReply,
  findReplyAttempt,
  retryUserTurn,
  saveUserTurn,
} from "@/lib/db/chat-messages"
import { getDirectChat } from "@/queries/chats"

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
  }),
  z.object({
    trigger: z.literal("regenerate-message"),
    chatId: chatIdSchema,
    messageId: z.uuid(),
    requestId: z.uuid(),
  }),
])

export async function POST(request: Request) {
  const { userId } = await auth()
  if (!userId) return new Response("Sign in to use chat.", { status: 401 })

  const result = requestSchema.safeParse(await request.json().catch(() => null))
  if (!result.success)
    return new Response("Invalid chat message.", { status: 400 })

  const input = result.data
  const { chatId, messageId } = input
  if (!(await getDirectChat(chatId, userId)))
    return new Response(null, { status: 404 })

  const requestId =
    input.trigger === "regenerate-message" ? input.requestId : messageId
  let attempt = await findReplyAttempt(chatId, requestId)

  if (!attempt) {
    const pending = await findPendingReply(chatId)
    if (pending) await refreshReplyStatus(pending)
    try {
      if (input.trigger === "submit-message") {
        attempt = await saveUserTurn(chatId, messageId, input.text)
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
    return new Response(
      "A reply is already in progress or this turn cannot be retried.",
      {
        status: 409,
      }
    )
  }

  try {
    const attached = await ensureReplyRun(attempt)
    if (attached) return replyStream(attached)
  } catch (error) {
    console.error("Could not start chat reply", error)
  }
  return new Response("Could not start the reply. Please try again.", {
    status: 503,
  })
}
