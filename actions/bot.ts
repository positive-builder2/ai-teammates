"use server"

import { auth } from "@clerk/nextjs/server"
import { and, eq, exists, sql } from "drizzle-orm"
import { nanoid } from "nanoid"
import { revalidatePath } from "next/cache"

import { db } from "@/lib/db"
import { createBotSchema } from "@/lib/db/bot-validation"
import { bots, chatMembers, chats } from "@/lib/db/schema"

type BotActionResult = { ok: true } | { ok: false; error: string }

export async function createBot(input: unknown): Promise<BotActionResult> {
  const { userId } = await auth.protect()
  const result = createBotSchema.safeParse(input)

  if (!result.success) {
    return { ok: false, error: result.error.issues[0].message }
  }

  const botId = nanoid()
  const chatId = nanoid()

  try {
    await db.batch([
      db.insert(bots).values({
        ...result.data,
        id: botId,
        instructions: result.data.instructions || null,
        userid: userId,
      }),
      db.insert(chats).values({ id: chatId, userid: userId, kind: "direct" }),
      db.insert(chatMembers).values({ chatId, botId }),
    ])
  } catch {
    return { ok: false, error: "Could not create the bot. Try again." }
  }

  revalidatePath("/(dashboard)", "layout")
  return { ok: true }
}

export async function updateBot(
  botId: string,
  input: unknown
): Promise<BotActionResult> {
  const { userId } = await auth.protect()
  if (typeof botId !== "string" || !botId) {
    return { ok: false, error: "Bot not found." }
  }

  const result = createBotSchema.safeParse(input)
  if (!result.success) {
    return { ok: false, error: result.error.issues[0].message }
  }

  try {
    const [updatedBot] = await db
      .update(bots)
      .set({ ...result.data, instructions: result.data.instructions || null })
      .where(and(eq(bots.id, botId), eq(bots.userid, userId)))
      .returning({ id: bots.id })

    if (!updatedBot) return { ok: false, error: "Bot not found." }
  } catch {
    return { ok: false, error: "Could not update the bot. Try again." }
  }

  revalidatePath("/(dashboard)", "layout")
  return { ok: true }
}

export async function deleteBot(botId: string): Promise<BotActionResult> {
  const { userId } = await auth.protect()
  if (typeof botId !== "string" || !botId) {
    return { ok: false, error: "Bot not found." }
  }

  try {
    const ownedBot = and(eq(bots.id, botId), eq(bots.userid, userId))
    const botMembership = db
      .select({ one: sql`1` })
      .from(chatMembers)
      .innerJoin(bots, eq(bots.id, chatMembers.botId))
      .where(and(eq(chatMembers.chatId, chats.id), ownedBot))

    const [, [deletedBot]] = await db.batch([
      db
        .delete(chats)
        .where(
          and(
            eq(chats.userid, userId),
            eq(chats.kind, "direct"),
            exists(botMembership)
          )
        ),
      db.delete(bots).where(ownedBot).returning({ id: bots.id }),
    ])

    if (!deletedBot) return { ok: false, error: "Bot not found." }
  } catch {
    return { ok: false, error: "Could not delete the bot. Try again." }
  }

  revalidatePath("/(dashboard)", "layout")
  return { ok: true }
}
