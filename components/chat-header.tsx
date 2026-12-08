import { MonitorIcon } from "lucide-react"

import { BotDialog } from "@/components/bot-dialog"
import { ChatAvatar } from "@/components/chat-avatar"
import { ChatDesktopToggle } from "@/components/chat-desktop"
import { ThemeToggle } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import type { getChat } from "@/queries/chats"

export function ChatHeader({
  chat,
  desktopPanelId,
}: {
  chat: Awaited<ReturnType<typeof getChat>>
  desktopPanelId: string
}) {
  const { bot } = chat

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-background pr-4 pl-2">
      <h1 className="min-w-0 flex-1 text-sm font-medium">
        {bot ? (
          <BotDialog
            key={bot.id}
            bot={bot}
            trigger={
              <Button
                type="button"
                variant="ghost"
                className="max-w-full justify-start"
                aria-label={`Edit ${bot.name}`}
              >
                <ChatAvatar seed={bot.avatar} className="size-5" />
                <span className="truncate">{bot.name}</span>
              </Button>
            }
          />
        ) : (
          <span className="flex items-center gap-2.5 px-2.5">
            <ChatAvatar seed={chat.id} className="size-5" />
            <span className="truncate">Untitled chat</span>
          </span>
        )}
      </h1>
      <ThemeToggle />
      <ChatDesktopToggle panelId={desktopPanelId}>
        <MonitorIcon data-icon="inline-start" aria-hidden="true" />
      </ChatDesktopToggle>
    </header>
  )
}
