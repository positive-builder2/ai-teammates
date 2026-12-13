import { notFound } from "next/navigation"

import {
  ChatDesktopLayout,
  ChatDesktopProvider,
} from "@/components/chat-desktop"
import { ChatHeader } from "@/components/chat-header"
import { chatMessagesFromTurns } from "@/lib/chat-message"
import { getUserBots } from "@/queries/bot"
import { getChat } from "@/queries/chats"

import { ChatConversation } from "./chat-conversation"

export default async function Page({
  params,
}: {
  params: Promise<{ chatId: string }>
}) {
  const { chatId } = await params
  const result = await getChat(chatId)

  if (!result) notFound()

  const { turns, ...chat } = result
  const bots = chat.kind === "group" ? await getUserBots() : []
  const messages = chatMessagesFromTurns(turns)
  const latestAttempt = turns.at(-1)?.attempt
  const desktopPanelId =
    chat.kind === "direct" ? `chat-desktop-${chat.id}` : undefined
  const conversation = (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <ChatHeader chat={chat} bots={bots} desktopPanelId={desktopPanelId} />
      <ChatConversation
        key={chat.id}
        chatId={chat.id}
        groupBots={
          chat.kind === "group"
            ? chat.members.map(({ id, name, avatar }) => ({ id, name, avatar }))
            : undefined
        }
        initialMessages={messages}
        pendingRequestId={
          latestAttempt?.status === "pending"
            ? latestAttempt.requestId
            : undefined
        }
        initialReplyStatus={latestAttempt?.status}
      />
    </div>
  )

  return (
    <main className="min-h-0 min-w-0 flex-1">
      {desktopPanelId ? (
        <ChatDesktopProvider key={chat.id}>
          <ChatDesktopLayout chatId={chat.id} panelId={desktopPanelId}>
            {conversation}
          </ChatDesktopLayout>
        </ChatDesktopProvider>
      ) : (
        conversation
      )}
    </main>
  )
}
