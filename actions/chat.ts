"use server"

import { auth } from "@clerk/nextjs/server"
import { and, eq, inArray } from "drizzle-orm"
import { nanoid } from "nanoid"
import { revalidatePath } from "next/cache"

import { db } from "@/lib/db"
import { createGroupChatSchema } from "@/lib/db/group-chat-validation"
import { bots, chatMembers, chats } from "@/lib/db/schema"

export async function createGroupChat(input: unknown) {
  const { userId } = await auth.protect()
  const result = createGroupChatSchema.safeParse(input)
  if (!result.success) return { error: result.error.issues[0].message }

  const { name, botIds } = result.data
  const chatId = nanoid()
  try {
    const members = await db
      .select({ id: bots.id })
      .from(bots)
      .where(and(eq(bots.userid, userId), inArray(bots.id, botIds)))

    if (members.length !== botIds.length) {
      return { error: "One or more selected bots are unavailable." }
    }

    await db.batch([
      db
        .insert(chats)
        .values({ id: chatId, userid: userId, kind: "group", name }),
      db.insert(chatMembers).values(botIds.map((botId) => ({ chatId, botId }))),
    ])
  } catch {
    return { error: "Could not create the group chat. Try again." }
  }

  revalidatePath("/(dashboard)", "layout")
  return { chatId }
}
