import { formatDistanceStrict } from "date-fns"
import { cookies } from "next/headers"
import Link from "next/link"

import { AppSidebar } from "@/components/app-sidebar"
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { isNeonConnectionError } from "@/lib/db/neon-connection"
import { SIDEBAR_COOKIE_NAME } from "@/lib/sidebar-cookie"
import { getUserBots, getUserChats } from "@/queries/bot"

import { DatabaseUnavailable } from "./database-unavailable"

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const dashboardData = await Promise.all([
    getUserChats(),
    getUserBots(),
    cookies(),
  ]).catch((error: unknown) => {
    if (!isNeonConnectionError(error)) throw error
    console.warn("The dashboard could not connect to Neon.")
    return null
  })
  if (!dashboardData) return <DatabaseUnavailable />

  const [chats, bots, cookieStore] = dashboardData
  const defaultOpen = cookieStore.get(SIDEBAR_COOKIE_NAME)?.value !== "false"
  const now = new Date()
  const sidebarChats = chats.map((chat) => ({
    ...chat,
    lastMessageAge: formatDistanceStrict(chat.lastMessageAt, now, {
      roundingMethod: "floor",
    }),
  }))

  return (
    <SidebarProvider defaultOpen={defaultOpen} className="h-dvh min-h-0">
      <AppSidebar chats={sidebarChats} bots={bots} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-2 border-b px-2 py-1 md:hidden">
          <SidebarTrigger
            type="button"
            aria-label="Toggle navigation"
            className="size-11"
          />
          <Link
            href="/"
            className="flex min-h-11 items-center px-2 text-sm font-medium"
          >
            AI Teammates
          </Link>
        </header>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          {children}
        </div>
      </div>
    </SidebarProvider>
  )
}
