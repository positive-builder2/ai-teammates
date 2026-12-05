import "server-only"

import { auth } from "@clerk/nextjs/server"
import { and, asc, eq, isNotNull, or, sql } from "drizzle-orm"

import { db } from "@/lib/db"
import { bots, chatMembers, chats } from "@/lib/db/schema"

export function firstChatBot(userId: string) {
  return db
    .select({
      id: bots.id,
      name: bots.name,
      avatar: bots.avatar,
      job: bots.job,
      instructions: bots.instructions,
    })
    .from(chatMembers)
    .innerJoin(bots, eq(bots.id, chatMembers.botId))
    .where(and(eq(chatMembers.chatId, chats.id), eq(bots.userid, userId)))
    .orderBy(asc(chatMembers.joinedAt), asc(chatMembers.botId))
    .limit(1)
    .as("first_bot")
}

export async function getChat(chatId: string) {
  const { userId } = await auth.protect()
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
