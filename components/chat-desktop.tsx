"use client"

import { createContext, useContext, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"

const ChatDesktopContext = createContext<{
  open: boolean
  toggle: () => void
} | null>(null)

function useChatDesktop() {
  const desktop = useContext(ChatDesktopContext)
  if (!desktop)
    throw new Error("Chat desktop controls require ChatDesktopProvider.")
  return desktop
}

export function ChatDesktopProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)

  return (
    <ChatDesktopContext
      value={{ open, toggle: () => setOpen((open) => !open) }}
    >
      {children}
    </ChatDesktopContext>
  )
}

export function ChatDesktopToggle({
  panelId,
  children,
}: {
  panelId: string
  children: ReactNode
}) {
  const { open, toggle } = useChatDesktop()

  return (
    <Button
      type="button"
      variant="secondary"
      size="icon-sm"
      aria-label="Desktop"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      onClick={toggle}
    >
      {children}
    </Button>
  )
}

export function ChatDesktopWhenOpen({ children }: { children: ReactNode }) {
  const { open } = useChatDesktop()
  return open ? children : null
}
