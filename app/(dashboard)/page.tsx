import { auth } from "@clerk/nextjs/server"
import { desc, eq } from "drizzle-orm"
import { nanoid } from "nanoid"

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
import { db } from "@/lib/db"
import { bots } from "@/lib/db/schema"

export default async function Page() {
  const { userId } = await auth.protect()
  const userBots = await db
    .select({
      id: bots.id,
      avatar: bots.avatar,
      name: bots.name,
      job: bots.job,
    })
    .from(bots)
    .where(eq(bots.userid, userId))
    .orderBy(desc(bots.createdAt))

  if (userBots.length) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-medium">Your bots</h1>
          <BotDialog />
        </div>
        <ItemGroup aria-label="Your bots">
          {userBots.map((bot) => (
            <Item key={bot.id} role="listitem" variant="outline">
              <ItemMedia>
                <ChatAvatar seed={bot.avatar} />
              </ItemMedia>
              <ItemContent className="min-w-0 break-words">
                <ItemTitle className="max-w-full">{bot.name}</ItemTitle>
                <ItemDescription>{bot.job}</ItemDescription>
              </ItemContent>
            </Item>
          ))}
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
