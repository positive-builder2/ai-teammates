import { formatDistanceStrict } from "date-fns"
import { cookies } from "next/headers"

import { AppSidebar } from "@/components/app-sidebar"
import { SidebarProvider } from "@/components/ui/sidebar"
import { SIDEBAR_COOKIE_NAME } from "@/lib/sidebar-cookie"
import { getUserBots, getUserChats } from "@/queries/bot"

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const [chats, bots, cookieStore] = await Promise.all([
    getUserChats(),
    getUserBots(),
    cookies(),
  ])
  const defaultOpen = cookieStore.get(SIDEBAR_COOKIE_NAME)?.value !== "false"
  const now = new Date()
  const sidebarChats = chats.map((chat) => ({
    ...chat,
    lastMessageAge: formatDistanceStrict(chat.lastMessageAt, now, {
      roundingMethod: "floor",
    }),
  }))

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar chats={sidebarChats} bots={bots} />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </SidebarProvider>
  )
}
