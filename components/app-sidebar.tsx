"use client"

import { Dialog } from "@base-ui/react/dialog"
import { UserButton } from "@clerk/nextjs"
import { PlusIcon, UsersIcon } from "lucide-react"
import { useRef, useState } from "react"

import { BotDialog } from "@/components/bot-dialog"
import { ChatAvatar } from "@/components/chat-avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
} from "@/components/ui/sidebar"
import type { getUserChats } from "@/queries/bot"

type SidebarChat = Awaited<ReturnType<typeof getUserChats>>[number] & {
  lastMessageAge: string
}

export function AppSidebar({ chats }: { chats: SidebarChat[] }) {
  const createMenuTrigger = useRef<HTMLButtonElement>(null)
  const openBotAfterMenu = useRef(false)
  const [botDialogHandle] = useState(() => Dialog.createHandle())

  return (
    <Sidebar>
      <SidebarHeader className="flex-row justify-end">
        <DropdownMenu
          onOpenChangeComplete={(open) => {
            if (open || !openBotAfterMenu.current) return
            openBotAfterMenu.current = false
            botDialogHandle.open(null)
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
                className="aria-expanded:not-hover:bg-transparent"
              />
            }
          >
            <PlusIcon aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-48">
            <DropdownMenuGroup>
              <DropdownMenuItem
                onClick={() => {
                  openBotAfterMenu.current = true
                }}
              >
                <PlusIcon aria-hidden="true" />
                Create a new bot
              </DropdownMenuItem>
              <DropdownMenuItem>
                <UsersIcon aria-hidden="true" />
                Create group chat
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <BotDialog handle={botDialogHandle} finalFocus={createMenuTrigger} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu aria-label="Chats" className="gap-1">
              {chats.map((chat) => (
                <SidebarMenuItem key={chat.id}>
                  <SidebarMenuButton
                    render={<div />}
                    size="lg"
                    className="h-auto min-h-12"
                  >
                    <ChatAvatar seed={chat.bot?.avatar ?? chat.id} />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="flex min-w-0 items-baseline justify-between gap-2">
                        <span className="truncate font-medium">
                          {chat.name ?? chat.bot?.name ?? "Untitled chat"}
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
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="mt-auto">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="w-full! justify-start! hover:bg-sidebar-accent! hover:text-sidebar-accent-foreground! focus-visible:ring-2! active:bg-sidebar-accent! active:text-sidebar-accent-foreground!"
              render={({ className }) => (
                <UserButton
                  showName
                  appearance={{
                    elements: {
                      rootBox: { display: "block", width: "100%" },
                      userButtonTrigger: className,
                      userButtonBox: "w-full min-w-0 gap-2",
                      userButtonAvatarBox:
                        "order-first size-[1.5rem]! shrink-0",
                      userButtonOuterIdentifier:
                        "truncate ps-0 text-sm text-inherit!",
                    },
                  }}
                />
              )}
            />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
