"use server"

import { auth } from "@clerk/nextjs/server"
import { and, eq, inArray, notInArray } from "drizzle-orm"
import { nanoid } from "nanoid"
import { revalidatePath } from "next/cache"

import { paidPlan, paidPlanRequired } from "@/lib/billing"
import { db, transactionDb } from "@/lib/db"
import {
  createGroupChatSchema,
  updateGroupChatSchema,
} from "@/lib/db/group-chat-validation"
import { bots, chatMembers, chats } from "@/lib/db/schema"

async function ownsSelectedBots(userId: string, botIds: string[]) {
  const members = await db
    .select({ id: bots.id })
    .from(bots)
    .where(and(eq(bots.userid, userId), inArray(bots.id, botIds)))

  return members.length === botIds.length
}

export async function createGroupChat(input: unknown) {
  const { userId, has } = await auth.protect()
  if (!has({ plan: paidPlan })) return { error: paidPlanRequired }
  const result = createGroupChatSchema.safeParse(input)
  if (!result.success) return { error: result.error.issues[0].message }

  const { name, botIds } = result.data
  const chatId = nanoid()
  try {
    if (!(await ownsSelectedBots(userId, botIds))) {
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

export async function updateGroupChat(chatId: string, input: unknown) {
  const { userId, has } = await auth.protect()
  if (!has({ plan: paidPlan })) return { error: paidPlanRequired }
  if (typeof chatId !== "string" || !chatId) {
    return { error: "Group chat not found." }
  }

  const result = updateGroupChatSchema.safeParse(input)
  if (!result.success) return { error: result.error.issues[0].message }

  const { name, botIds } = result.data
  try {
    if (botIds.length && !(await ownsSelectedBots(userId, botIds))) {
      return { error: "One or more selected bots are unavailable." }
    }

    const updated = await transactionDb.transaction(async (tx) => {
      const [group] = await tx
        .update(chats)
        .set({ name })
        .where(
          and(
            eq(chats.id, chatId),
            eq(chats.userid, userId),
            eq(chats.kind, "group")
          )
        )
        .returning({ id: chats.id })

      if (!group) return false
      await tx
        .delete(chatMembers)
        .where(
          and(
            eq(chatMembers.chatId, group.id),
            notInArray(chatMembers.botId, botIds)
          )
        )
      if (botIds.length) {
        await tx
          .insert(chatMembers)
          .values(botIds.map((botId) => ({ chatId: group.id, botId })))
          .onConflictDoNothing()
      }
      return true
    })
    if (!updated) return { error: "Group chat not found." }
  } catch {
    return { error: "Could not update the group chat. Try again." }
  }

  revalidatePath("/(dashboard)", "layout")
  return { chatId }
}

export async function deleteGroupChat(chatId: string) {
  const { userId } = await auth.protect()
  if (typeof chatId !== "string" || !chatId) {
    return { ok: false, error: "Group chat not found." } as const
  }

  try {
    const [deleted] = await db
      .delete(chats)
      .where(
        and(
          eq(chats.id, chatId),
          eq(chats.userid, userId),
          eq(chats.kind, "group")
        )
      )
      .returning({ id: chats.id })

    if (!deleted) return { ok: false, error: "Group chat not found." } as const
  } catch {
    return {
      ok: false,
      error: "Could not delete the group chat. Try again.",
    } as const
  }

  revalidatePath("/(dashboard)", "layout")
  return { ok: true } as const
}
