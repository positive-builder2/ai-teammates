import type { UIMessage } from "ai"
import { notFound } from "next/navigation"

import { ChatHeader } from "@/components/chat-header"
import { loadChatTurns } from "@/lib/db/chat-messages"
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

  const turns = await loadChatTurns(chat.id)
  const messages = turns.flatMap<UIMessage>(
    ({ messageId, userText, assistantText }) => [
      {
        id: messageId,
        role: "user",
        parts: [{ type: "text", text: userText }],
      },
      ...(assistantText
        ? [
            {
              id: `reply-${messageId}`,
              role: "assistant" as const,
              parts: [{ type: "text" as const, text: assistantText }],
            },
          ]
        : []),
    ]
  )
  const latestAttempt = turns.at(-1)?.attempt

  return (
    <div className="flex h-dvh min-h-0 flex-col">
      <ChatHeader chat={chat} />
      <ChatConversation
        key={chat.id}
        chatId={chat.id}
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
}
