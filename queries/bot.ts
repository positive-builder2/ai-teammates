import "server-only"

import { auth } from "@clerk/nextjs/server"
import { and, asc, desc, eq, isNotNull, or, sql } from "drizzle-orm"

import { db } from "@/lib/db"
import { chats } from "@/lib/db/schema"
import { firstChatBot } from "@/queries/chats"

export async function getUserChats() {
  const { userId } = await auth.protect()

  const firstBot = firstChatBot(userId)

  return db
    .select({
      id: chats.id,
      name: chats.name,
      lastMessagePreview: chats.lastMessagePreview,
      lastMessageAt: chats.lastMessageAt,
      bot: { name: firstBot.name, avatar: firstBot.avatar },
    })
    .from(chats)
    .leftJoinLateral(firstBot, sql`true`)
    .where(
      and(
        eq(chats.userid, userId),
        or(eq(chats.kind, "group"), isNotNull(firstBot.id))
      )
    )
    .orderBy(desc(chats.lastMessageAt), asc(chats.id))
}
