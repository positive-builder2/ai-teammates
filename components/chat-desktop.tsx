"use client"

import { captureMessage, withScope } from "@sentry/nextjs"
import type RFB from "@novnc/novnc"
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { Button } from "@/components/ui/button"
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
  waiting: [
    "Waiting for the sandbox",
    "The live view connects when the desktop is ready.",
  ],
  disconnected: [
    "Desktop disconnected",
    "Could not connect to the Daytona desktop.",
  ],
  stopped: [
    "Sandbox stopped",
    "Start the desktop or send a request that uses it.",
  ],
  missing: ["Sandbox missing", "Daytona could not find this bot’s sandbox."],
  unavailable: [
    "Desktop unavailable",
    "This bot has no Daytona sandbox configured.",
  ],
  denied: ["Desktop unavailable", "You don’t have access to this desktop."],
  expired: [
    "Desktop session ended",
    "The live view can connect again when a new session starts.",
  ],
  "session-ending": ["Sandbox session ending", "Try reconnecting in a moment."],
  "limit-reached": [
    "Sandbox limit reached",
    usageLimitMessages.sandbox_seconds,
  ],
}

const ChatDesktopContext = createContext<{
  open: boolean
  replyInProgress: boolean
  setOpen: (open: boolean) => void
  setReplyInProgress: (active: boolean) => void
} | null>(null)

function useChatDesktop() {
  const desktop = useContext(ChatDesktopContext)
  if (!desktop)
    throw new Error("Chat desktop controls require ChatDesktopProvider.")
  return desktop
}

export function ChatDesktopProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [replyInProgress, setReplyInProgress] = useState(false)

  return (
    <ChatDesktopContext
      value={{ open, replyInProgress, setOpen, setReplyInProgress }}
    >
      {children}
    </ChatDesktopContext>
  )
}

export function useDesktopReplyStatus(isResponding: boolean) {
  const setReplyInProgress = useContext(ChatDesktopContext)?.setReplyInProgress
  useEffect(() => {
    setReplyInProgress?.(isResponding)
  }, [isResponding, setReplyInProgress])
}

export function ChatDesktopToggle({
  panelId,
  children,
}: {
  panelId: string
  children: ReactNode
}) {
  const { open, setOpen } = useChatDesktop()
  const { checkPaidAccess } = usePaidAccess()
  const label = open ? "Hide desktop" : "Watch desktop"

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className="max-sm:size-11"
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      onClick={() => {
        if (open || checkPaidAccess()) setOpen(!open)
      }}
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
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
  const { open } = useChatDesktop()
  const isMobile = useIsMobile()

  return (
    <ResizablePanelGroup
      orientation={isMobile ? "vertical" : "horizontal"}
      resizeTargetMinimumSize={{ coarse: 32, fine: 10 }}
    >
      <ResizablePanel id="chat">{children}</ResizablePanel>
      {open && (
        <>
          <ResizableHandle withHandle aria-label="Resize desktop panel" />
          <ResizablePanel
            id={panelId}
            defaultSize={isMobile ? "40%" : "35%"}
            minSize="20%"
            maxSize="60%"
          >
            <ChatDesktopViewer chatId={chatId} />
          </ResizablePanel>
        </>
      )}
    </ResizablePanelGroup>
  )
}

function ChatDesktopViewer({ chatId }: { chatId: string }) {
  const { showUpgradeToast, showUsageLimitToast } = usePaidAccess()
  const { replyInProgress } = useChatDesktop()
  const screen = useRef<HTMLDivElement>(null)
  const connection = useRef<RFB | null>(null)
  const checking = useRef(false)
  const watchedReply = useRef(false)
  const [request, setRequest] = useState({ start: false })
  const [status, setStatus] = useState<DesktopStatus>("loading")
  const [hasControl, setHasControl] = useState(false)
  const waiting =
    status === "waiting" || status === "expired" || status === "stopped"

  useEffect(() => {
    function checkForDesktop() {
      if (!checking.current) setRequest({ start: false })
    }

    if (replyInProgress) {
      watchedReply.current = true
      if (!waiting) return
      const timer = window.setInterval(checkForDesktop, 3000)
      return () => window.clearInterval(timer)
    }

    const justFinished = watchedReply.current
    watchedReply.current = false
    if (waiting && justFinished) {
      const timer = window.setTimeout(checkForDesktop, 0)
      return () => window.clearTimeout(timer)
    }
  }, [replyInProgress, waiting])

  useEffect(() => {
    const target = screen.current
    const controller = new AbortController()
    let stopSocket: (() => void) | undefined
    let expiresTimer: number | undefined
    let connectTimer: number | undefined

    function closeViewer() {
      window.clearTimeout(expiresTimer)
      window.clearTimeout(connectTimer)
      stopSocket?.()
      stopSocket = undefined
      connection.current = null
    }

    function expireViewer() {
      closeViewer()
      setStatus("expired")
      // A tool may have renewed the lease since this signed URL was issued.
      if (!controller.signal.aborted) setRequest({ start: false })
    }

    function reportDisconnect(
      reason:
        | "desktop_request"
        | "desktop_unavailable"
        | "viewer_setup"
        | "socket_closed"
        | "socket_timeout"
        | "credentials_required"
    ) {
      closeViewer()
      setStatus("disconnected")
      withScope((scope) => {
        scope.setTag("desktopFailureReason", reason)
        scope.addEventProcessor((event) => ({ ...event, breadcrumbs: [] }))
        captureMessage("Daytona desktop connection failed", "warning")
      })
    }

    function onConnect() {
      window.clearTimeout(connectTimer)
      setHasControl(false)
      setStatus("connected")
    }

    async function connect() {
      checking.current = true
      let phase: "desktop_request" | "viewer_setup" = "desktop_request"
      try {
        const endpoint = `/api/chat/${encodeURIComponent(chatId)}/desktop`
        const response = await fetch(
          request.start ? endpoint : `${endpoint}?mode=watch`,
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
        if (result.status === "disconnected") {
          reportDisconnect("desktop_unavailable")
          return
        }
        if (result.status !== "ready") {
          setStatus(result.status)
          return
        }

        phase = "viewer_setup"
        const { default: RFB } = await import("@novnc/novnc")
        if (controller.signal.aborted || !target) return

        const { url, expiresAt } = result
        let retried = false

        function openSocket(container: HTMLElement) {
          if (Date.now() >= expiresAt) {
            closeViewer()
            setStatus("expired")
            return
          }

          const viewer = new RFB(container, url, {
            shared: true,
            wsProtocols: ["binary"],
          })
          viewer.viewOnly = true
          viewer.focusOnClick = false
          connection.current = viewer

          function onSocketFailure(reason: "socket_closed" | "socket_timeout") {
            if (controller.signal.aborted) return
            if (Date.now() >= expiresAt) return expireViewer()
            if (retried) return reportDisconnect(reason)

            retried = true
            window.clearTimeout(connectTimer)
            stopSocket?.()
            setStatus("loading")
            try {
              openSocket(container)
            } catch {
              reportDisconnect("viewer_setup")
            }
          }

          const onDisconnect = () => onSocketFailure("socket_closed")
          const onCredentialsRequired = () =>
            reportDisconnect("credentials_required")
          stopSocket = () => {
            viewer.removeEventListener("connect", onConnect)
            viewer.removeEventListener("disconnect", onDisconnect)
            viewer.removeEventListener(
              "credentialsrequired",
              onCredentialsRequired
            )
            viewer.disconnect()
          }
          viewer.scaleViewport = true
          viewer.addEventListener("connect", onConnect)
          viewer.addEventListener("disconnect", onDisconnect)
          viewer.addEventListener("credentialsrequired", onCredentialsRequired)
          connectTimer = window.setTimeout(
            () => onSocketFailure("socket_timeout"),
            20_000
          )
        }

        expiresTimer = window.setTimeout(
          expireViewer,
          Math.max(0, expiresAt - Date.now())
        )
        openSocket(target)
      } catch {
        if (!controller.signal.aborted) reportDisconnect(phase)
      } finally {
        if (!controller.signal.aborted) checking.current = false
      }
    }

    void connect()
    return () => {
      controller.abort()
      closeViewer()
    }
  }, [request, chatId, showUpgradeToast, showUsageLimitToast])

  const canReconnect = status === "disconnected" || status === "session-ending"

  function toggleControl() {
    const viewer = connection.current
    if (!viewer) return
    viewer.viewOnly = hasControl
    viewer.focusOnClick = !hasControl
    screen.current
      ?.querySelector("canvas")
      ?.setAttribute("tabindex", hasControl ? "-1" : "0")
    if (hasControl) viewer.blur()
    else viewer.focus()
    setHasControl(!hasControl)
  }

  return (
    <section
      aria-label="Bot desktop"
      className="flex h-full min-h-0 min-w-0 flex-col"
    >
      <div className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-x-2 border-b px-3">
        <h2 className="text-sm font-medium">Live desktop</h2>
        {status === "connected" && (
          <Button
            type="button"
            variant={hasControl ? "outline" : "default"}
            size="sm"
            className={
              hasControl
                ? "rounded-full px-3"
                : "rounded-full bg-blue-600 px-3 text-white hover:bg-blue-700"
            }
            aria-label={
              hasControl ? "Stop controlling the desktop" : undefined
            }
            onClick={toggleControl}
          >
            {hasControl ? "Stop" : "Take control"}
          </Button>
        )}
        {waiting && !replyInProgress && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              setStatus("loading")
              setRequest({ start: true })
            }}
          >
            Start desktop
          </Button>
        )}
        {canReconnect && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              setStatus("loading")
              setRequest({ start: false })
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
