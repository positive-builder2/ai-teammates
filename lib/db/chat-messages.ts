import "server-only"

import { and, asc, desc, eq, isNull, lte, or, sql } from "drizzle-orm"

import { db } from "@/lib/db"
import { chatReplyAttempts, chats, chatTurns } from "@/lib/db/schema"

export type ReplyAttempt = typeof chatReplyAttempts.$inferSelect

export function ownedChatTurnsQuery(chatId: string, userId: string) {
  const latestAttempt = db
    .select({
      status: chatReplyAttempts.status,
      requestId: chatReplyAttempts.requestId,
      botId: chatReplyAttempts.botId,
    })
    .from(chatReplyAttempts)
    .where(
      and(
        eq(chatReplyAttempts.chatId, chatTurns.chatId),
        eq(chatReplyAttempts.messageId, chatTurns.messageId)
      )
    )
    .orderBy(desc(chatReplyAttempts.id))
    .limit(1)
    .as("latest_attempt")

  return db
    .select({
      messageId: chatTurns.messageId,
      userText: chatTurns.userText,
      assistantText: chatTurns.assistantText,
      attempt: {
        status: latestAttempt.status,
        requestId: latestAttempt.requestId,
        botId: latestAttempt.botId,
      },
    })
    .from(chatTurns)
    .innerJoin(chats, eq(chats.id, chatTurns.chatId))
    .leftJoinLateral(latestAttempt, sql`true`)
    .where(and(eq(chatTurns.chatId, chatId), eq(chats.userid, userId)))
    .orderBy(asc(chatTurns.id))
}

export async function findReplyAttempt(chatId: string, replyId: string) {
  const [attempt] = await db
    .select()
    .from(chatReplyAttempts)
    .where(
      and(
        eq(chatReplyAttempts.chatId, chatId),
        or(
          eq(chatReplyAttempts.requestId, replyId),
          eq(chatReplyAttempts.runId, replyId)
        )
      )
    )
  return attempt
}

export function submissionAttemptsQuery(
  chatId: string,
  userId: string,
  requestId: string
) {
  return db
    .select({ attempt: chatReplyAttempts })
    .from(chatReplyAttempts)
    .innerJoin(chats, eq(chats.id, chatReplyAttempts.chatId))
    .where(
      and(
        eq(chatReplyAttempts.chatId, chatId),
        eq(chats.userid, userId),
        or(
          eq(chatReplyAttempts.requestId, requestId),
          eq(chatReplyAttempts.status, "pending")
        )
      )
    )
}

export async function saveUserTurn(
  chatId: string,
  messageId: string,
  text: string,
  botId?: string
) {
  const [, [attempt]] = await db.batch([
    db.insert(chatTurns).values({ chatId, messageId, userText: text }),
    db
      .insert(chatReplyAttempts)
      .values({ chatId, messageId, requestId: messageId, botId })
      .returning(),
    db
      .update(chats)
      .set({
        lastMessagePreview: sql`left(${text}, 160)`,
        lastMessageAt: sql`now()`,
      })
      .where(eq(chats.id, chatId)),
  ])
  return attempt
}

export async function retryUserTurn(
  chatId: string,
  messageId: string,
  requestId: string
) {
  const latestTurn = db
    .select({
      messageId: chatTurns.messageId,
      assistantText: chatTurns.assistantText,
    })
    .from(chatTurns)
    .where(eq(chatTurns.chatId, chatId))
    .orderBy(desc(chatTurns.id))
    .limit(1)
    .as("latest_turn")

  await db.execute(sql`
    INSERT INTO ${chatReplyAttempts} (chat_id, message_id, request_id, bot_id)
    SELECT ${chatId}, ${latestTurn.messageId}, ${requestId}, previous.bot_id
    FROM ${latestTurn}
    INNER JOIN LATERAL (
      SELECT bot_id FROM ${chatReplyAttempts}
      WHERE chat_id = ${chatId} AND message_id = ${latestTurn.messageId}
      ORDER BY id DESC
      LIMIT 1
    ) previous ON true
    WHERE ${latestTurn.messageId} = ${messageId}
      AND ${latestTurn.assistantText} IS NULL
    ON CONFLICT DO NOTHING
  `)
}

export async function attachReplyRun(attemptId: number, runId: string) {
  const [attempt] = await db
    .update(chatReplyAttempts)
    .set({ runId })
    .where(
      and(
        eq(chatReplyAttempts.id, attemptId),
        or(isNull(chatReplyAttempts.runId), eq(chatReplyAttempts.runId, runId))
      )
    )
    .returning()
  return attempt
}

export async function endPendingReply(
  attemptId: number,
  status: "failed" | "stopped",
  onlyUnattached = false
) {
  const [attempt] = await db
    .update(chatReplyAttempts)
    .set({ status })
    .where(
      and(
        eq(chatReplyAttempts.id, attemptId),
        eq(chatReplyAttempts.status, "pending"),
        onlyUnattached ? isNull(chatReplyAttempts.runId) : undefined
      )
    )
    .returning()
  return attempt
}

export async function loadReplyContext(chatId: string, messageId: string) {
  const target = db
    .select({ id: chatTurns.id })
    .from(chatTurns)
    .where(
      and(eq(chatTurns.chatId, chatId), eq(chatTurns.messageId, messageId))
    )

  const turns = await db
    .select({
      userText: chatTurns.userText,
      assistantText: chatTurns.assistantText,
    })
    .from(chatTurns)
    .where(
      and(
        eq(chatTurns.chatId, chatId),
        lte(chatTurns.id, sql<number>`(${target})`)
      )
    )
    .orderBy(asc(chatTurns.id))

  return turns.flatMap(({ userText, assistantText }) => [
    { role: "user" as const, content: userText },
    ...(assistantText
      ? [{ role: "assistant" as const, content: assistantText }]
      : []),
  ])
}

export async function completeReply(attemptId: number, text: string) {
  // The pending attempt is the write guard. A Stop that wins the race
  // prevents both the assistant message and the sidebar preview from changing.
  await db.execute(sql`
    WITH completed AS (
      UPDATE ${chatReplyAttempts}
      SET status = 'completed'
      WHERE id = ${attemptId} AND status = 'pending'
      RETURNING chat_id, message_id
    ), saved AS (
      UPDATE ${chatTurns}
      SET assistant_text = ${text}
      FROM completed
      WHERE ${chatTurns.chatId} = completed.chat_id
        AND ${chatTurns.messageId} = completed.message_id
      RETURNING ${chatTurns.chatId}
    )
    UPDATE ${chats}
    SET last_message_preview = left(${text}, 160), last_message_at = now()
    FROM saved
    WHERE ${chats.id} = saved.chat_id
  `)
}
