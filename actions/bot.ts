"use server"

import { auth } from "@clerk/nextjs/server"
import { nanoid } from "nanoid"
import { revalidatePath } from "next/cache"

import { db } from "@/lib/db"
import { createBotSchema } from "@/lib/db/bot-validation"
import { bots, chatMembers, chats } from "@/lib/db/schema"

export async function createBot(
  input: unknown
): Promise<{ ok: true } | { ok: false; error: string }> {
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
