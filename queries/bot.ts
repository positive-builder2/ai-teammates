import "server-only"

import { auth } from "@clerk/nextjs/server"
import { and, asc, desc, eq, gt, or, sql } from "drizzle-orm"
import { cache } from "react"

import { db } from "@/lib/db"
import { retryNeonRead } from "@/lib/db/neon-connection"
import { bots, chatMembers, chats } from "@/lib/db/schema"

export const getUserBots = cache(async () => {
  const { userId } = await auth.protect()
  const query = db
    .select({
      id: bots.id,
      name: bots.name,
      avatar: bots.avatar,
      job: bots.job,
      createdAt: bots.createdAt,
    })
    .from(bots)
    .where(eq(bots.userid, userId))
    .orderBy(asc(bots.name), asc(bots.id))
  return retryNeonRead(() => query.execute())
})

export const getUserChats = cache(async () => {
  const { userId } = await auth.protect()

  const membership = db
    .select({
      members: sql<{ id: string; name: string; avatar: string }[]>`
        coalesce(json_agg(json_build_object(
          'id', ${bots.id}, 'name', ${bots.name}, 'avatar', ${bots.avatar}
        ) order by ${chatMembers.joinedAt}, ${chatMembers.botId}), '[]')
      `.as("members"),
      count: sql<number>`count(*)`.as("member_count"),
    })
    .from(chatMembers)
    .innerJoin(bots, eq(bots.id, chatMembers.botId))
    .where(and(eq(chatMembers.chatId, chats.id), eq(bots.userid, userId)))
    .as("membership")

  const query = db
    .select({
      id: chats.id,
      kind: chats.kind,
      name: chats.name,
      lastMessagePreview: chats.lastMessagePreview,
      lastMessageAt: chats.lastMessageAt,
      members: membership.members,
    })
    .from(chats)
    .innerJoinLateral(membership, sql`true`)
    .where(
      and(
        eq(chats.userid, userId),
        or(eq(chats.kind, "group"), gt(membership.count, 0))
      )
    )
    .orderBy(desc(chats.lastMessageAt), asc(chats.id))
  return retryNeonRead(() => query.execute())
})
