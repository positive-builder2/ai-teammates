import { nanoid } from "nanoid"
import Link from "next/link"

import { BotDialog } from "@/components/bot-dialog"
import { ChatAvatar } from "@/components/chat-avatar"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { getUserBots, getUserChats } from "@/queries/bot"

export default async function Page() {
  const [bots, chats] = await Promise.all([getUserBots(), getUserChats()])
  const userBots = bots.toSorted(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  )
  const directChatIds = new Map<string, string>()
  for (const chat of chats) {
    const member = chat.members[0]
    if (chat.kind === "direct" && member && !directChatIds.has(member.id)) {
      directChatIds.set(member.id, chat.id)
    }
  }

  if (userBots.length) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-medium">Your bots</h1>
          <BotDialog />
        </div>
        <ItemGroup aria-label="Your bots">
          {userBots.map((bot) => {
            const chatId = directChatIds.get(bot.id)
            return (
              <div key={bot.id} role="listitem">
                <Item
                  variant="outline"
                  render={
                    chatId ? (
                      <Link href={`/chats/${encodeURIComponent(chatId)}`} />
                    ) : undefined
                  }
                >
                  <ItemMedia>
                    <ChatAvatar seed={bot.avatar} />
                  </ItemMedia>
                  <ItemContent className="min-w-0 wrap-anywhere">
                    <ItemTitle className="max-w-full">{bot.name}</ItemTitle>
                    <ItemDescription>{bot.job}</ItemDescription>
                  </ItemContent>
                </Item>
              </div>
            )
          })}
        </ItemGroup>
      </main>
    )
  }

  return (
    <main className="flex flex-1">
      <Empty>
        <EmptyHeader>
          <EmptyMedia className="mb-4" aria-hidden="true">
            <ChatAvatar seed={nanoid()} />
          </EmptyMedia>
          <EmptyTitle role="heading" aria-level={1}>
            Meet your first bot
          </EmptyTitle>
          <EmptyDescription className="max-w-[22rem] text-wrap">
            Every bot gets its own personality, memory, and face. Spin one up
            and start the conversation.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <BotDialog />
        </EmptyContent>
      </Empty>
    </main>
  )
}
