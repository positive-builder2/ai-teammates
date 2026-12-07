import { auth } from "@clerk/nextjs/server"

import { cancelReplyRun } from "@/lib/chat-replies"
import { endPendingReply, findReplyAttempt } from "@/lib/db/chat-messages"
import { getDirectChat } from "@/queries/chats"

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ chatId: string; replyId: string }> }
) {
  const { userId } = await auth()
  if (!userId) return new Response(null, { status: 401 })

  const { chatId, replyId } = await params
  if (!(await getDirectChat(chatId, userId)))
    return new Response(null, { status: 404 })

  let attempt = await findReplyAttempt(chatId, replyId)
  if (!attempt) return new Response(null, { status: 404 })

  if (attempt.status === "pending") {
    attempt =
      (await endPendingReply(attempt.id, "stopped")) ??
      (await findReplyAttempt(chatId, replyId))
  }
  if (attempt?.status !== "stopped") return new Response(null, { status: 409 })

  if (attempt.runId) await cancelReplyRun(attempt.runId)
  return new Response(null, { status: 204 })
}
