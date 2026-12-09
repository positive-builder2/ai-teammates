import { UsersIcon } from "lucide-react"

import { ChatAvatar } from "@/components/chat-avatar"
import { cn } from "@/lib/utils"

const positions = {
  pair: ["top-1/2 left-0 -translate-y-1/2", "top-1/2 right-0 -translate-y-1/2"],
  triangle: [
    "top-0 left-1/2 -translate-x-1/2",
    "bottom-0 left-0",
    "right-0 bottom-0",
  ],
  grid: ["top-0 left-0", "top-0 right-0", "bottom-0 left-0"],
}

export function GroupChatAvatar({
  members,
  className,
}: {
  members: { id: string; avatar: string }[]
  className?: string
}) {
  if (members.length < 2) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-md bg-muted",
          className
        )}
      >
        <UsersIcon className="size-1/2" />
      </span>
    )
  }

  const layout =
    members.length === 2 ? "pair" : members.length === 3 ? "triangle" : "grid"

  return (
    <span
      aria-hidden="true"
      className={cn("relative size-8 shrink-0 overflow-hidden", className)}
    >
      {members.slice(0, 3).map((member, index) => (
        <ChatAvatar
          key={member.id}
          seed={member.avatar}
          className={cn(
            "absolute",
            layout === "pair" ? "size-[62.5%]" : "size-1/2",
            positions[layout][index]
          )}
        />
      ))}
      {members.length > 3 && (
        <span
          className="absolute right-0 bottom-0 grid size-1/2 place-items-center rounded-full bg-muted text-[0.375rem] leading-none font-semibold text-muted-foreground"
          title={`${members.length - 3} more bots`}
        >
          +{members.length - 3}
        </span>
      )}
    </span>
  )
}
