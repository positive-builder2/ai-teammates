import "server-only"

import { auth } from "@clerk/nextjs/server"
import { and, asc, eq, sql } from "drizzle-orm"

import { db } from "@/lib/db"
import { bots, chatMembers, chats } from "@/lib/db/schema"

export function firstChatBot(userId: string | typeof chats.userid) {
  return db
    .select({
      id: bots.id,
      name: bots.name,
      avatar: bots.avatar,
      job: bots.job,
      instructions: bots.instructions,
      sandboxId: bots.sandboxid,
    })
    .from(chatMembers)
    .innerJoin(bots, eq(bots.id, chatMembers.botId))
    .where(and(eq(chatMembers.chatId, chats.id), eq(bots.userid, userId)))
    .orderBy(asc(chatMembers.joinedAt), asc(chatMembers.botId))
    .limit(1)
    .as("first_bot")
}

export async function getChatReplyBot(chatId: string) {
  const firstBot = firstChatBot(chats.userid)

  const [bot] = await db
    .select({
      name: firstBot.name,
      job: firstBot.job,
      instructions: firstBot.instructions,
      sandboxId: firstBot.sandboxId,
    })
    .from(chats)
    .innerJoinLateral(firstBot, sql`true`)
    .where(and(eq(chats.id, chatId), eq(chats.kind, "direct")))

  return bot
}

export async function getDirectChat(chatId: string, userId: string) {
  const firstBot = firstChatBot(userId)

  const [chat] = await db
    .select({
      id: chats.id,
      bot: {
        id: firstBot.id,
        name: firstBot.name,
        avatar: firstBot.avatar,
        job: firstBot.job,
        instructions: firstBot.instructions,
      },
    })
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
  return getDirectChat(chatId, userId)
}
