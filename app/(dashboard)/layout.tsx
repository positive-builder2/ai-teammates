import { formatDistanceStrict } from "date-fns"

import { AppSidebar } from "@/components/app-sidebar"
import { SidebarProvider } from "@/components/ui/sidebar"
import { getUserChats } from "@/queries/bot"

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const chats = await getUserChats()
  const now = new Date()
  const sidebarChats = chats.map((chat) => ({
    ...chat,
    lastMessageAge: formatDistanceStrict(chat.lastMessageAt, now, {
      roundingMethod: "floor",
    }),
  }))

  return (
    <SidebarProvider>
      <AppSidebar chats={sidebarChats} />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </SidebarProvider>
  )
}
