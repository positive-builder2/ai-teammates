"use server"

import { auth } from "@clerk/nextjs/server"
import { and, eq, exists, sql } from "drizzle-orm"
import { nanoid } from "nanoid"
import { revalidatePath } from "next/cache"

import { createBotSandbox, deleteBotSandbox } from "@/lib/daytona"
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
  let sandboxId: string

  try {
    sandboxId = await createBotSandbox(botId)
  } catch (error) {
    console.error("Could not create Daytona sandbox for bot", botId, error)
    return {
      ok: false,
      error: "Could not create the bot's sandbox. Try again.",
    }
  }

  try {
    await db.batch([
      db.insert(bots).values({
        ...result.data,
        id: botId,
        instructions: result.data.instructions || null,
        userid: userId,
        sandboxid: sandboxId,
      }),
      db.insert(chats).values({ id: chatId, userid: userId, kind: "direct" }),
      db.insert(chatMembers).values({ chatId, botId }),
    ])
  } catch {
    try {
      // The database may have committed the batch before the response failed.
      const [savedBot] = await db
        .select({ id: bots.id })
        .from(bots)
        .where(and(eq(bots.id, botId), eq(bots.userid, userId)))

      if (!savedBot) {
        await deleteBotSandbox(sandboxId)
        return { ok: false, error: "Could not create the bot. Try again." }
      }
    } catch {
      console.error("Could not verify bot creation or clean up its sandbox", {
        botId,
        sandboxId,
      })
      return {
        ok: false,
        error: "Could not confirm bot creation. Refresh and check your bots.",
      }
    }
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
    const [bot] = await db
      .select({ sandboxId: bots.sandboxid })
      .from(bots)
      .where(ownedBot)
    if (!bot) return { ok: false, error: "Bot not found." }

    if (bot.sandboxId) await deleteBotSandbox(bot.sandboxId)

    const botMembership = db
      .select({ one: sql`1` })
      .from(chatMembers)
      .innerJoin(bots, eq(bots.id, chatMembers.botId))
      .where(and(eq(chatMembers.chatId, chats.id), ownedBot))

    await db.batch([
      db
        .delete(chats)
        .where(
          and(
            eq(chats.userid, userId),
            eq(chats.kind, "direct"),
            exists(botMembership)
          )
        ),
      db.delete(bots).where(ownedBot),
    ])
  } catch {
    return { ok: false, error: "Could not delete the bot. Try again." }
  }

  revalidatePath("/(dashboard)", "layout")
  return { ok: true }
}
