import { auth } from "@clerk/nextjs/server"

import {
  paidPlan,
  paidPlanRequired,
  paidPlanRequiredStatus,
} from "@/lib/billing"
import {
  ensureReplyRun,
  refreshReplyStatus,
  replyStream,
} from "@/lib/chat-replies"
import { findReplyAttempt } from "@/lib/db/chat-messages"
import { getOwnedChat } from "@/queries/chats"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ chatId: string; replyId: string }> }
) {
  const { userId, has } = await auth()
  if (!userId) return new Response(null, { status: 401 })
  if (!has({ plan: paidPlan }))
    return new Response(paidPlanRequired, { status: paidPlanRequiredStatus })

  const { chatId, replyId } = await params
  if (!(await getOwnedChat(chatId, userId)))
    return new Response(null, { status: 404 })

  const startIndex = Number(
    new URL(request.url).searchParams.get("startIndex") ?? 0
  )
  if (!Number.isSafeInteger(startIndex) || startIndex < 0) {
    return new Response("Invalid stream position.", { status: 400 })
  }

  let attempt = await findReplyAttempt(chatId, replyId)
  if (!attempt) return new Response(null, { status: 404 })

  if (attempt.status === "pending") {
    await refreshReplyStatus(attempt)
    attempt = await findReplyAttempt(chatId, replyId)
  }
  if (attempt) {
    const attached = await ensureReplyRun(attempt, userId)
    if (attached) return replyStream(attached, startIndex)
  }
  return new Response(null, { status: 404 })
}
