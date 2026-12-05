import { notFound } from "next/navigation"

import { ChatHeader } from "@/components/chat-header"
import { getChat } from "@/queries/chats"

import { ChatConversation } from "./chat-conversation"

export default async function Page({
  params,
}: {
  params: Promise<{ chatId: string }>
}) {
  const { chatId } = await params
  const chat = await getChat(chatId)

  if (!chat) notFound()

  return (
    <div className="flex h-dvh min-h-0 flex-col">
      <ChatHeader chat={chat} />
      <ChatConversation key={chat.id} chatId={chat.id} />
    </div>
  )
}
