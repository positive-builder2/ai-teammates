"use server"

import { auth } from "@clerk/nextjs/server"
import { revalidatePath } from "next/cache"

import { db } from "@/lib/db"
import { createBotSchema } from "@/lib/db/bot-validation"
import { bots } from "@/lib/db/schema"

export async function createBot(
  input: unknown
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { userId } = await auth.protect()
  const result = createBotSchema.safeParse(input)

  if (!result.success) {
    return { ok: false, error: result.error.issues[0].message }
  }

  try {
    await db.insert(bots).values({
      ...result.data,
      instructions: result.data.instructions || null,
      userid: userId,
    })
  } catch {
    return { ok: false, error: "Could not create the bot. Try again." }
  }

  revalidatePath("/")
  return { ok: true }
}
