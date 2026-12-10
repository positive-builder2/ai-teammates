import { MonitorIcon } from "lucide-react"

import { BotDialog } from "@/components/bot-dialog"
import { ChatAvatar } from "@/components/chat-avatar"
import { ChatDesktopToggle } from "@/components/chat-desktop"
import { GroupChatAvatar } from "@/components/group-chat-avatar"
import { GroupChatDialog } from "@/components/group-chat-dialog"
import { ThemeToggle } from "@/components/theme-provider"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { getUserBots } from "@/queries/bot"
import type { getChat } from "@/queries/chats"

export function ChatHeader({
  chat,
  bots,
  desktopPanelId,
}: {
  chat: Omit<NonNullable<Awaited<ReturnType<typeof getChat>>>, "turns">
  bots: Awaited<ReturnType<typeof getUserBots>>
  desktopPanelId?: string
}) {
  const bot = chat.members[0]

  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b bg-background px-2 md:h-12 md:gap-2 md:pr-4">
      <h1 className="min-w-0 flex-1 text-sm font-medium">
        {chat.kind === "group" ? (
          <GroupChatDialog
            key={chat.id}
            bots={bots}
            group={{
              id: chat.id,
              name: chat.name,
              botIds: chat.members.map((member) => member.id),
            }}
            trigger={
              <Button
                type="button"
                variant="ghost"
                className="max-w-full justify-start max-md:h-11"
                aria-label={
                  chat.name ? `Edit group chat ${chat.name}` : "Edit group chat"
                }
                title="Edit group chat"
              >
                <GroupChatAvatar members={chat.members} className="size-5" />
                <span className="truncate">{chat.name ?? "Group chat"}</span>
                <Badge variant="secondary" className="hidden sm:inline-flex">
                  Group
                </Badge>
              </Button>
            }
          />
        ) : bot ? (
          <BotDialog
            key={bot.id}
            bot={bot}
            trigger={
              <Button
                type="button"
                variant="ghost"
                className="max-w-full justify-start max-md:h-11"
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
      {desktopPanelId && (
        <ChatDesktopToggle panelId={desktopPanelId}>
          <MonitorIcon data-icon="inline-start" aria-hidden="true" />
        </ChatDesktopToggle>
      )}
    </header>
  )
}
