import { auth } from "@clerk/nextjs/server"

import { getBotDesktop } from "@/lib/daytona"
import { getDirectChat } from "@/queries/chats"

const headers = { "Cache-Control": "no-store" }

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ chatId: string }> }
) {
  const { userId } = await auth()
  if (!userId) return new Response(null, { status: 401, headers })

  const { chatId } = await params
  const chat = await getDirectChat(chatId, userId)
  if (!chat) return new Response(null, { status: 404, headers })

  const desktop = chat.sandboxId
    ? await getBotDesktop(chat.sandboxId)
    : { status: "unavailable" }
  return Response.json(desktop, { headers })
}
