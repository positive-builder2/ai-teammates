import "server-only"

import { auth } from "@clerk/nextjs/server"
import { and, asc, eq, isNotNull, or, sql } from "drizzle-orm"

import { db } from "@/lib/db"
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

export async function getOwnedChat(chatId: string, userId: string) {
  const firstBot = firstChatBot(userId)
  const [chat] = await db
    .select({ id: chats.id, kind: chats.kind, name: chats.name })
    .from(chats)
    .leftJoinLateral(firstBot, sql`true`)
    .where(
      and(
        eq(chats.id, chatId),
        eq(chats.userid, userId),
        or(eq(chats.kind, "group"), isNotNull(firstBot.id))
      )
    )
  return chat
}

export async function getDirectChat(chatId: string, userId: string) {
  const firstBot = firstChatBot(userId)
  const [chat] = await db
    .select({ id: chats.id, sandboxId: firstBot.sandboxId })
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
  const chat = await getOwnedChat(chatId, userId)
  if (!chat) return

  const members = await db
    .select(botProfile)
    .from(chatMembers)
    .innerJoin(bots, eq(bots.id, chatMembers.botId))
    .where(and(eq(chatMembers.chatId, chat.id), eq(bots.userid, userId)))
    .orderBy(asc(chatMembers.joinedAt), asc(chatMembers.botId))

  return { ...chat, members }
}
