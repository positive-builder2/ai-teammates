import "server-only"

import { auth } from "@clerk/nextjs/server"
import { and, asc, eq, exists, isNotNull, or, sql } from "drizzle-orm"

import { db } from "@/lib/db"
import { retryNeonRead } from "@/lib/db/neon-connection"
import {
  ownedChatTurnsQuery,
  submissionAttemptsQuery,
} from "@/lib/db/chat-messages"
import { bots, chatMembers, chats } from "@/lib/db/schema"

const botProfile = {
  id: bots.id,
  name: bots.name,
  avatar: bots.avatar,
  job: bots.job,
  instructions: bots.instructions,
}

function ownedMembers(userId: string | typeof chats.userid) {
  return and(eq(chatMembers.chatId, chats.id), eq(bots.userid, userId))
}

function firstChatBot(userId: string | typeof chats.userid, botId?: string) {
  return db
    .select({ ...botProfile, sandboxId: bots.sandboxid })
    .from(chatMembers)
    .innerJoin(bots, eq(bots.id, chatMembers.botId))
    .where(and(ownedMembers(userId), botId ? eq(bots.id, botId) : undefined))
    .orderBy(asc(chatMembers.joinedAt), asc(chatMembers.botId))
    .limit(1)
    .as("first_bot")
}

export async function getChatReplyBot(chatId: string, botId?: string | null) {
  const bot = firstChatBot(chats.userid, botId ?? undefined)
  const [profile] = await db
    .select({
      kind: chats.kind,
      id: bot.id,
      userId: chats.userid,
      name: bot.name,
      job: bot.job,
      instructions: bot.instructions,
      sandboxId: bot.sandboxId,
    })
    .from(chats)
    .innerJoinLateral(bot, sql`true`)
    .where(
      and(eq(chats.id, chatId), eq(chats.kind, botId ? "group" : "direct"))
    )

  return profile
}

function ownedChatQuery(chatId: string, userId: string, botId?: string) {
  const firstBot = firstChatBot(userId)
  const recipient = botId
    ? exists(
        db
          .select({ id: bots.id })
          .from(chatMembers)
          .innerJoin(bots, eq(bots.id, chatMembers.botId))
          .where(and(ownedMembers(userId), eq(bots.id, botId)))
      )
    : sql<boolean>`false`
  return db
    .select({
      id: chats.id,
      kind: chats.kind,
      name: chats.name,
      hasRecipient: sql<boolean>`${recipient}`,
    })
    .from(chats)
    .leftJoinLateral(firstBot, sql`true`)
    .where(
      and(
        eq(chats.id, chatId),
        eq(chats.userid, userId),
        or(eq(chats.kind, "group"), isNotNull(firstBot.id))
      )
    )
}

export async function getOwnedChat(chatId: string, userId: string) {
  const [chat] = await ownedChatQuery(chatId, userId)
  return chat
}

export async function getChatReplyAdmission(
  chatId: string,
  userId: string,
  requestId: string,
  recipientId?: string
) {
  const [[chat], rows] = await db.batch([
    ownedChatQuery(chatId, userId, recipientId),
    submissionAttemptsQuery(chatId, userId, requestId),
  ])
  const attempts = rows.map(({ attempt }) => attempt)
  return {
    chat,
    attempt: attempts.find((attempt) => attempt.requestId === requestId),
    pending: attempts.find((attempt) => attempt.status === "pending"),
  }
}

export async function getDirectChat(chatId: string, userId: string) {
  const firstBot = firstChatBot(userId)
  const [chat] = await db
    .select({ id: chats.id, botId: firstBot.id, sandboxId: firstBot.sandboxId })
    .from(chats)
    .innerJoinLateral(firstBot, sql`true`)
    .where(
      and(
        eq(chats.id, chatId),
        eq(chats.userid, userId),
        eq(chats.kind, "direct")
      )
    )
  return chat
}

export async function getChat(chatId: string) {
  const { userId } = await auth.protect()
  const members = db
    .select({
      ...botProfile,
      joinedAt: chatMembers.joinedAt,
    })
    .from(chatMembers)
    .innerJoin(bots, eq(bots.id, chatMembers.botId))
    .where(ownedMembers(userId))
    .as("members")

  const chatQuery = db
    .select({
      chat: { id: chats.id, kind: chats.kind, name: chats.name },
      member: {
        id: members.id,
        name: members.name,
        avatar: members.avatar,
        job: members.job,
        instructions: members.instructions,
      },
    })
    .from(chats)
    .leftJoinLateral(members, sql`true`)
    .where(
      and(
        eq(chats.id, chatId),
        eq(chats.userid, userId),
        or(eq(chats.kind, "group"), isNotNull(members.id))
      )
    )
    .orderBy(asc(members.joinedAt), asc(members.id))

  const [rows, turns] = await retryNeonRead(() =>
    db.batch([chatQuery, ownedChatTurnsQuery(chatId, userId)])
  )
  const first = rows[0]
  if (!first) return
  return {
    ...first.chat,
    members: rows.flatMap(({ member }) => (member ? [member] : [])),
    turns,
  }
}
