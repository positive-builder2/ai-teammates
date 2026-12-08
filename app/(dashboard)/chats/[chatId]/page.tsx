import type { UIMessage } from "ai"
import { notFound } from "next/navigation"

import {
  ChatDesktopProvider,
  ChatDesktopWhenOpen,
} from "@/components/chat-desktop"
import { ChatHeader } from "@/components/chat-header"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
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
  const desktopPanelId = `chat-desktop-${chat.id}`

  return (
    <div className="h-dvh min-h-0">
      <ChatDesktopProvider key={chat.id}>
        <ResizablePanelGroup orientation="horizontal">
          <ResizablePanel id="chat">
            <div className="flex h-full min-h-0 flex-col">
              <ChatHeader chat={chat} desktopPanelId={desktopPanelId} />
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
          </ResizablePanel>
          <ChatDesktopWhenOpen>
            <ResizableHandle aria-label="Resize desktop panel" />
            <ResizablePanel
              id={desktopPanelId}
              defaultSize="35%"
              minSize="20%"
              maxSize="60%"
            />
          </ChatDesktopWhenOpen>
        </ResizablePanelGroup>
      </ChatDesktopProvider>
    </div>
  )
}
