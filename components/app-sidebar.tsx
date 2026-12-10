"use client"

import { Dialog } from "@base-ui/react/dialog"
import { UserButton } from "@clerk/nextjs"
import { GaugeIcon, PlusIcon, SearchIcon, UsersIcon } from "lucide-react"
import Link from "next/link"
import { useParams, usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"

import { BotDialog } from "@/components/bot-dialog"
import { ChatAvatar } from "@/components/chat-avatar"
import { GroupChatAvatar } from "@/components/group-chat-avatar"
import { GroupChatDialog } from "@/components/group-chat-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { DialogTrigger } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Kbd } from "@/components/ui/kbd"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import type { getUserBots, getUserChats } from "@/queries/bot"

type SidebarChat = Awaited<ReturnType<typeof getUserChats>>[number] & {
  lastMessageAge: string
}

function chatName(chat: SidebarChat) {
  return chat.kind === "group"
    ? (chat.name ?? "Group chat")
    : (chat.members[0]?.name ?? "Untitled chat")
}

function chatHref(chatId: string) {
  return `/chats/${encodeURIComponent(chatId)}`
}

function ChatSummary({ chat }: { chat: SidebarChat }) {
  return (
    <>
      {chat.kind === "group" ? (
        <GroupChatAvatar members={chat.members} />
      ) : (
        <ChatAvatar seed={chat.members[0]?.avatar ?? chat.id} />
      )}
      <span data-chat-summary className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 items-baseline justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium">{chatName(chat)}</span>
            {chat.kind === "group" && <Badge variant="secondary">Group</Badge>}
          </span>
          <time
            className="shrink-0 text-xs text-muted-foreground"
            dateTime={chat.lastMessageAt.toISOString()}
          >
            {chat.lastMessageAge}
          </time>
        </span>
        {chat.lastMessagePreview && (
          <span className="truncate text-xs text-muted-foreground">
            {chat.lastMessagePreview}
          </span>
        )}
      </span>
    </>
  )
}

const subscribeToPlatform = () => () => {}

export function AppSidebar({
  chats,
  bots,
}: {
  chats: SidebarChat[]
  bots: Awaited<ReturnType<typeof getUserBots>>
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { chatId: activeChatId } = useParams<{ chatId?: string }>()
  const { isMobile, setOpenMobile, state } = useSidebar()
  const isCollapsed = state === "collapsed" && !isMobile
  const createMenuTrigger = useRef<HTMLButtonElement>(null)
  const dialogAfterMenu = useRef<"bot" | "group" | null>(null)
  const [botDialogHandle] = useState(() => Dialog.createHandle())
  const [groupDialogHandle] = useState(() => Dialog.createHandle())
  const [searchHandle] = useState(() => Dialog.createHandle())
  const shortcut = useSyncExternalStore(
    subscribeToPlatform,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl+K"),
    () => "Ctrl+K"
  )

  useEffect(() => {
    setOpenMobile(false)
  }, [pathname, setOpenMobile])

  useEffect(() => {
    function openSearch(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "k" ||
        !(event.metaKey || event.ctrlKey) ||
        botDialogHandle.isOpen ||
        groupDialogHandle.isOpen
      ) {
        return
      }

      event.preventDefault()
      if (!searchHandle.isOpen) searchHandle.open(null)
    }

    window.addEventListener("keydown", openSearch)
    return () => window.removeEventListener("keydown", openSearch)
  }, [botDialogHandle, groupDialogHandle, searchHandle])

  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader className="group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-1">
          <DropdownMenu
            onOpenChangeComplete={(open) => {
              if (open) return
              const dialog = dialogAfterMenu.current
              dialogAfterMenu.current = null
              if (dialog === "bot") botDialogHandle.open(null)
              if (dialog === "group") groupDialogHandle.open(null)
            }}
          >
            <DropdownMenuTrigger
              render={
                <Button
                  ref={createMenuTrigger}
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Create"
                  title={isCollapsed ? "Create" : undefined}
                  className="self-end group-data-[collapsible=icon]:self-center aria-expanded:not-hover:bg-transparent max-md:mr-14 max-md:size-11"
                />
              }
            >
              <PlusIcon data-icon="inline-start" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto min-w-48">
              <DropdownMenuGroup>
                <DropdownMenuItem
                  onClick={() => {
                    dialogAfterMenu.current = "bot"
                  }}
                >
                  <PlusIcon aria-hidden="true" />
                  Create a new bot
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    dialogAfterMenu.current = "group"
                  }}
                >
                  <UsersIcon aria-hidden="true" />
                  Create a group chat
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <BotDialog handle={botDialogHandle} finalFocus={createMenuTrigger} />
          <GroupChatDialog
            bots={bots}
            handle={groupDialogHandle}
            finalFocus={createMenuTrigger}
          />
          <DialogTrigger
            handle={searchHandle}
            render={
              <Button
                type="button"
                variant={isCollapsed ? "ghost" : "outline"}
                size={isCollapsed ? "icon" : "default"}
                aria-label="Search chats"
                aria-keyshortcuts="Meta+K Control+K"
                title={isCollapsed ? "Search chats" : undefined}
                className={cn(
                  !isCollapsed &&
                    "h-11 w-full min-w-0 justify-start rounded-lg border border-input bg-transparent px-2.5 py-1 text-base text-muted-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-8 md:text-sm dark:bg-input/30"
                )}
              />
            }
          >
            <SearchIcon data-icon="inline-start" aria-hidden="true" />
            {!isCollapsed && (
              <>
                Search
                <Kbd
                  className="ml-auto hidden bg-transparent md:inline-flex"
                  aria-hidden="true"
                >
                  {shortcut}
                </Kbd>
              </>
            )}
          </DialogTrigger>
        </SidebarHeader>
        <SidebarContent className="group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto">
          <SidebarGroup className="group-data-[collapsible=icon]:px-1">
            <SidebarGroupContent>
              <SidebarMenu aria-label="Chats" className="gap-1">
                {chats.map((chat) => (
                  <SidebarMenuItem key={chat.id}>
                    <SidebarMenuButton
                      isActive={chat.id === activeChatId}
                      aria-current={
                        chat.id === activeChatId ? "page" : undefined
                      }
                      render={
                        <Link
                          href={chatHref(chat.id)}
                          onNavigate={() => setOpenMobile(false)}
                        />
                      }
                      size="lg"
                      aria-label={
                        isCollapsed
                          ? chat.kind === "group"
                            ? `${chatName(chat)}, group chat`
                            : chatName(chat)
                          : undefined
                      }
                      tooltip={isCollapsed ? chatName(chat) : undefined}
                      className="h-auto min-h-12 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:min-h-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:[&>[data-chat-summary]]:hidden"
                    >
                      <ChatSummary chat={chat} />
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="mt-auto group-data-[collapsible=icon]:px-1">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                className={cn(
                  "hover:bg-sidebar-accent! hover:text-sidebar-accent-foreground! focus-visible:ring-2! active:bg-sidebar-accent! active:text-sidebar-accent-foreground!",
                  isCollapsed ? "justify-center!" : "w-full! justify-start!"
                )}
                render={({ className }) => (
                  <UserButton
                    showName={!isCollapsed}
                    appearance={{
                      elements: {
                        rootBox: {
                          display: isCollapsed ? "flex" : "block",
                          justifyContent: "center",
                          width: "100%",
                        },
                        userButtonTrigger: className,
                        userButtonBox: cn(
                          "w-full min-w-0 gap-2",
                          isCollapsed && "justify-center"
                        ),
                        userButtonAvatarBox:
                          "order-first size-[1.5rem]! shrink-0",
                        userButtonOuterIdentifier:
                          "truncate ps-0 text-sm text-inherit!",
                      },
                    }}
                  >
                    <UserButton.MenuItems>
                      <UserButton.Link
                        href="/usage"
                        label="Usage"
                        labelIcon={<GaugeIcon />}
                      />
                    </UserButton.MenuItems>
                  </UserButton>
                )}
              />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        {!isMobile && (
          <SidebarRail
            type="button"
            tabIndex={0}
            aria-expanded={!isCollapsed}
            className="focus-visible:after:bg-sidebar-ring"
          />
        )}
      </Sidebar>
      <CommandDialog
        handle={searchHandle}
        title="Search chats"
        description="Find a chat by name or message preview."
      >
        <Command>
          <CommandInput placeholder="Search chats…" />
          <CommandList label="Chats">
            <CommandEmpty>
              {chats.length ? "No chats found." : "No chats yet."}
            </CommandEmpty>
            <CommandGroup>
              {chats.map((chat) => (
                <CommandItem
                  key={chat.id}
                  value={chat.id}
                  keywords={[
                    chatName(chat),
                    chat.lastMessagePreview ?? "",
                    chat.kind === "group" ? "group chat" : "direct chat",
                  ]}
                  onSelect={() => {
                    searchHandle.close()
                    setOpenMobile(false)
                    router.push(chatHref(chat.id))
                  }}
                >
                  <ChatSummary chat={chat} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}
