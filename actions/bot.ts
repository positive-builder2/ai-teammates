"use server"

import { auth } from "@clerk/nextjs/server"
import { and, eq, exists, sql } from "drizzle-orm"
import { nanoid } from "nanoid"
import { revalidatePath } from "next/cache"

import { paidPlan, paidPlanRequired, sandboxSlotsFull } from "@/lib/billing"
import {
  botSandboxStartupSeconds,
  createBotSandbox,
  deleteBotSandbox,
} from "@/lib/daytona"
import { db } from "@/lib/db"
import { createBotSchema } from "@/lib/db/bot-validation"
import { bots, chatMembers, chats, usageLedger } from "@/lib/db/schema"
import {
  releaseSandboxCreation,
  reserveSandboxCreation,
  UsageLimitError,
} from "@/lib/db/usage"
import { authorizeSandboxTime } from "@/lib/sandbox-usage"
import { getUsagePeriod } from "@/lib/usage-period"

type BotActionResult = { ok: true } | { ok: false; error: string }

async function releaseFailedBotCreation(botId: string) {
  try {
    await releaseSandboxCreation(botId)
  } catch (error) {
    console.error("Could not release bot creation slot", botId, error)
  }
}

export async function createBot(input: unknown): Promise<BotActionResult> {
  const { userId, has } = await auth.protect()
  if (!has({ plan: paidPlan })) return { ok: false, error: paidPlanRequired }
  const result = createBotSchema.safeParse(input)

  if (!result.success) {
    return { ok: false, error: result.error.issues[0].message }
  }

  const botId = nanoid()
  const chatId = nanoid()
  try {
    const period = await getUsagePeriod(userId)
    if (!period) return { ok: false, error: paidPlanRequired }
    if (!(await reserveSandboxCreation(period, botId))) {
      return { ok: false, error: sandboxSlotsFull }
    }
    const lease = await authorizeSandboxTime(
      period,
      botId,
      botSandboxStartupSeconds + 20
    )
    if (!lease) throw new UsageLimitError("sandbox_seconds")
  } catch (error) {
    await releaseFailedBotCreation(botId)
    if (error instanceof UsageLimitError)
      return { ok: false, error: error.message }
    console.error("Could not reserve bot usage", error)
    return {
      ok: false,
      error: "Could not verify your usage allowance. Try again.",
    }
  }
  let sandboxId: string

  try {
    sandboxId = await createBotSandbox(botId)
  } catch (error) {
    await releaseFailedBotCreation(botId)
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
      db
        .update(usageLedger)
        .set({ closedAt: new Date() })
        .where(eq(usageLedger.id, `bot:${botId}`)),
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
    } finally {
      await releaseFailedBotCreation(botId)
    }
  }

  revalidatePath("/(dashboard)", "layout")
  return { ok: true }
}

export async function updateBot(
  botId: string,
  input: unknown
): Promise<BotActionResult> {
  const { userId, has } = await auth.protect()
  if (!has({ plan: paidPlan })) return { ok: false, error: paidPlanRequired }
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
