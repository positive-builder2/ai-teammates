"use client"

import type RFB from "@novnc/novnc"
import { ArrowLeftIcon } from "lucide-react"
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { Spinner } from "@/components/ui/spinner"
import { useIsMobile } from "@/hooks/use-mobile"
import { usePaidAccess } from "@/hooks/use-paid-access"
import {
  paidPlanRequiredStatus,
  usageLimitMessages,
  usageLimitStatus,
} from "@/lib/billing"
import type { getBotDesktop } from "@/lib/daytona"
import { cn } from "@/lib/utils"

type DesktopResponse =
  | Awaited<ReturnType<typeof getBotDesktop>>
  | { status: "unavailable" | "session-ending" }

type DesktopStatus =
  | Exclude<DesktopResponse["status"], "ready">
  | "loading"
  | "connected"
  | "expired"
  | "denied"
  | "limit-reached"

const desktopMessages = {
  disconnected: [
    "Desktop disconnected",
    "Could not connect to the Daytona desktop.",
  ],
  stopped: ["Sandbox stopped", "Reconnect to start a new session."],
  missing: ["Sandbox missing", "Daytona could not find this bot’s sandbox."],
  unavailable: [
    "Desktop unavailable",
    "This bot has no Daytona sandbox configured.",
  ],
  denied: ["Desktop unavailable", "You don’t have access to this desktop."],
  expired: ["Desktop link expired", "Reconnect to get a fresh link."],
  "session-ending": ["Sandbox session ending", "Try reconnecting in a moment."],
  "limit-reached": [
    "Sandbox limit reached",
    usageLimitMessages.sandbox_seconds,
  ],
}

const ChatDesktopContext = createContext<{
  open: boolean
  isMobile: boolean
  setOpen: (open: boolean) => void
  triggerRef: RefObject<HTMLButtonElement | null>
} | null>(null)

function useChatDesktop() {
  const desktop = useContext(ChatDesktopContext)
  if (!desktop)
    throw new Error("Chat desktop controls require ChatDesktopProvider.")
  return desktop
}

export function ChatDesktopProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const isMobile = useIsMobile()
  const triggerRef = useRef<HTMLButtonElement>(null)

  return (
    <ChatDesktopContext value={{ open, isMobile, setOpen, triggerRef }}>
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
  const { open, isMobile, setOpen, triggerRef } = useChatDesktop()
  const { checkPaidAccess } = usePaidAccess()

  return (
    <Button
      ref={triggerRef}
      type="button"
      variant="secondary"
      size="icon-sm"
      className="max-md:size-11"
      aria-label="Desktop"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      aria-haspopup={isMobile ? "dialog" : undefined}
      onClick={() => {
        if (open || checkPaidAccess()) setOpen(!open)
      }}
    >
      {children}
    </Button>
  )
}

export function ChatDesktopLayout({
  chatId,
  panelId,
  children,
}: {
  chatId: string
  panelId: string
  children: ReactNode
}) {
  const { open, isMobile, setOpen, triggerRef } = useChatDesktop()

  return (
    <>
      <ResizablePanelGroup resizeTargetMinimumSize={{ coarse: 32, fine: 10 }}>
        <ResizablePanel id="chat">{children}</ResizablePanel>
        {open && !isMobile && (
          <>
            <ResizableHandle withHandle aria-label="Resize desktop panel" />
            <ResizablePanel
              id={panelId}
              defaultSize="35%"
              minSize="20%"
              maxSize="60%"
            >
              <ChatDesktopViewer chatId={chatId} />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
      {isMobile && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            id={panelId}
            showCloseButton={false}
            finalFocus={triggerRef}
            className="inset-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:max-w-none"
          >
            <DialogTitle className="sr-only">Bot desktop</DialogTitle>
            {open && <ChatDesktopViewer chatId={chatId} fullScreen />}
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

function ChatDesktopViewer({
  chatId,
  fullScreen = false,
}: {
  chatId: string
  fullScreen?: boolean
}) {
  const { showUpgradeToast, showUsageLimitToast } = usePaidAccess()
  const screen = useRef<HTMLDivElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<DesktopStatus>("loading")

  useEffect(() => {
    const target = screen.current
    const controller = new AbortController()
    let rfb: RFB | undefined
    let expiresTimer: number | undefined
    let connectTimer: number | undefined

    function closeViewer() {
      window.clearTimeout(expiresTimer)
      window.clearTimeout(connectTimer)
      rfb?.removeEventListener("connect", onConnect)
      rfb?.removeEventListener("disconnect", onDisconnect)
      rfb?.removeEventListener("credentialsrequired", onDisconnect)
      rfb?.disconnect()
      rfb = undefined
    }

    function onDisconnect() {
      closeViewer()
      setStatus("disconnected")
    }

    function onConnect() {
      window.clearTimeout(connectTimer)
      target?.querySelector("canvas")?.setAttribute("tabindex", "0")
      setStatus("connected")
    }

    async function connect() {
      try {
        const response = await fetch(
          `/api/chat/${encodeURIComponent(chatId)}/desktop`,
          { method: "POST", signal: controller.signal }
        )
        if (response.status === paidPlanRequiredStatus) {
          if (!controller.signal.aborted) {
            setStatus("denied")
            showUpgradeToast()
          }
          return
        }
        if (response.status === usageLimitStatus) {
          if (!controller.signal.aborted) {
            setStatus("limit-reached")
            showUsageLimitToast(usageLimitMessages.sandbox_seconds)
          }
          return
        }
        if (response.status === 401 || response.status === 404) {
          if (!controller.signal.aborted) setStatus("denied")
          return
        }
        if (!response.ok) throw new Error("Desktop request failed.")
        const result: DesktopResponse = await response.json()
        if (controller.signal.aborted) return
        if (result.status !== "ready") {
          setStatus(result.status)
          return
        }

        const { default: RFB } = await import("@novnc/novnc")
        if (controller.signal.aborted || !target) return

        rfb = new RFB(target, result.url, {
          shared: true,
          wsProtocols: ["binary"],
        })
        rfb.scaleViewport = true
        rfb.addEventListener("connect", onConnect)
        rfb.addEventListener("disconnect", onDisconnect)
        rfb.addEventListener("credentialsrequired", onDisconnect)
        connectTimer = window.setTimeout(onDisconnect, 20_000)
        expiresTimer = window.setTimeout(
          () => {
            closeViewer()
            setStatus("expired")
          },
          Math.max(0, result.expiresAt - Date.now())
        )
      } catch {
        if (!controller.signal.aborted) onDisconnect()
      }
    }

    void connect()
    return () => {
      controller.abort()
      closeViewer()
    }
  }, [attempt, chatId, showUpgradeToast, showUsageLimitToast])

  const canReconnect =
    status === "connected" ||
    status === "disconnected" ||
    status === "stopped" ||
    status === "session-ending" ||
    status === "expired"

  return (
    <section
      aria-label="Bot desktop"
      className="flex h-full min-h-0 min-w-0 flex-col"
    >
      <div
        className={cn(
          "flex shrink-0 items-center justify-between gap-2 border-b px-3",
          fullScreen ? "h-14" : "h-10"
        )}
      >
        {fullScreen ? (
          <DialogClose
            render={<Button type="button" variant="ghost" className="h-11" />}
          >
            <ArrowLeftIcon data-icon="inline-start" aria-hidden="true" />
            Back to chat
          </DialogClose>
        ) : (
          <h2 className="text-sm font-medium">Desktop</h2>
        )}
        {canReconnect && (
          <Button
            type="button"
            variant="ghost"
            size={fullScreen ? "default" : "xs"}
            className={cn(fullScreen && "h-11")}
            onClick={() => {
              setStatus("loading")
              setAttempt((attempt) => attempt + 1)
            }}
          >
            Reconnect
          </Button>
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        <div
          ref={screen}
          role="group"
          aria-label="Live bot desktop"
          className="absolute inset-0 overflow-hidden focus-within:ring-1 focus-within:ring-ring focus-within:ring-inset"
        />
        {status !== "connected" && (
          <div className="absolute inset-0 flex overflow-auto bg-background">
            <Empty
              className="m-auto max-w-full min-w-0 flex-none p-3"
              role="status"
            >
              {status === "loading" ? (
                <>
                  <Spinner aria-hidden="true" />
                  <EmptyTitle>Connecting to desktop…</EmptyTitle>
                </>
              ) : (
                <EmptyHeader>
                  <EmptyTitle>{desktopMessages[status][0]}</EmptyTitle>
                  <EmptyDescription>
                    {desktopMessages[status][1]}
                  </EmptyDescription>
                </EmptyHeader>
              )}
            </Empty>
          </div>
        )}
      </div>
    </section>
  )
}
