"use client"

import { useChat } from "@ai-sdk/react"
import { WorkflowChatTransport } from "@ai-sdk/workflow/client"
import { zodResolver } from "@hookform/resolvers/zod"
import { getToolName, isToolUIPart } from "ai"
import { useRouter } from "next/navigation"
import { memo, useMemo, useRef, useState } from "react"
import { useForm } from "react-hook-form"

import "katex/dist/katex.min.css"
import "streamdown/styles.css"

import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation"
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message"
import { ChatBotSelector, ChatToolCalls } from "@/components/chat"
import { ChatAvatar } from "@/components/chat-avatar"
import { useDesktopReplyStatus } from "@/components/chat-desktop"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { usePaidAccess } from "@/hooks/use-paid-access"
import { paidPlanRequired, paidPlanRequiredStatus } from "@/lib/billing"
import {
  chatMessageSchema,
  type ActiveReplyConflict,
  type ChatMessage,
} from "@/lib/chat-message"

type GroupBot = { id: string; name: string; avatar: string }

class ActiveReplyError extends Error {
  constructor(readonly conflict: ActiveReplyConflict) {
    super("A reply is already in progress.")
  }
}

function isVisibleToolCall(part: ChatMessage["parts"][number]) {
  return isToolUIPart(part) && getToolName(part) !== "view_screen"
}

const ChatMessageRow = memo(function ChatMessageRow({
  message,
  groupBots,
  isAnimating,
}: {
  message: ChatMessage
  groupBots?: GroupBot[]
  isAnimating: boolean
}) {
  const text = message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n\n")

  const hasVisibleCalls = message.parts.some(isVisibleToolCall)
  if (!text && !hasVisibleCalls) return null
  const author = groupBots?.find((bot) => bot.id === message.metadata?.botId)

  return (
    <Message from={message.role} className="max-md:max-w-full">
      <MessageContent>
        {message.role === "assistant" && author && (
          <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
            <ChatAvatar seed={author.avatar} className="size-5" />
            <span className="min-w-0 wrap-anywhere">{author.name}</span>
          </div>
        )}
        {message.role === "assistant" && (
          <ChatToolCalls parts={message.parts} />
        )}
        {text &&
          (message.role === "assistant" ? (
            <MessageResponse
              className="wrap-anywhere"
              isAnimating={isAnimating}
            >
              {text}
            </MessageResponse>
          ) : (
            <p className="wrap-anywhere whitespace-pre-wrap">{text}</p>
          ))}
      </MessageContent>
    </Message>
  )
})

export function ChatConversation({
  chatId,
  groupBots,
  initialMessages,
  pendingRequestId,
  initialReplyStatus,
}: {
  chatId: string
  groupBots?: GroupBot[]
  initialMessages: ChatMessage[]
  pendingRequestId?: string
  initialReplyStatus?: "pending" | "completed" | "stopped" | "failed"
}) {
  const router = useRouter()
  const { checkPaidAccess, showUpgradeToast } = usePaidAccess()
  const [requestId, setRequestId] = useState(pendingRequestId)
  const [botId, setBotId] = useState(
    initialMessages.findLast((message) => message.role === "user")?.metadata
      ?.botId
  )
  const recipient = groupBots?.find((bot) => bot.id === botId)
  const sending = useRef(false)
  const activeReplyConflict = useRef<ActiveReplyConflict>(undefined)
  const [resumeOnMount] = useState(!!pendingRequestId)
  const [stopping, setStopping] = useState(false)
  const [notice, setNotice] = useState(
    initialReplyStatus === "stopped"
      ? "Reply stopped."
      : initialReplyStatus === "failed"
        ? "Gemini could not reply. Please try again."
        : ""
  )
  const {
    register,
    handleSubmit,
    getValues,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(chatMessageSchema),
    defaultValues: { text: "" },
  })
  const transport = useMemo(() => {
    const replyApi = `/api/chat/${chatId}/replies`
    const transport = new WorkflowChatTransport<ChatMessage>({
      fetch: async (input, init) => {
        const response = await fetch(input, init)
        if (response.status === paidPlanRequiredStatus)
          throw new Error(paidPlanRequired)
        if (response.status === 409) {
          if (
            response.headers.get("content-type")?.includes("application/json")
          ) {
            const conflict = (await response.json()) as ActiveReplyConflict
            if (conflict.code === "active-reply")
              throw new ActiveReplyError(conflict)
          } else {
            throw new Error(await response.text())
          }
        }
        return response
      },
      onChatSendMessage: (_response, { trigger, messages }) => {
        if (trigger !== "submit-message") return
        const text = messages
          .at(-1)
          ?.parts.find((part) => part.type === "text")?.text
        if (getValues("text").trim() === text) reset()
      },
      api: replyApi,
      prepareSendMessagesRequest: ({
        id,
        messages,
        trigger,
        messageId,
        body,
      }) => {
        const message = messages.at(-1)
        return {
          api: "/api/chat",
          body:
            trigger === "regenerate-message"
              ? { chatId: id, trigger, messageId, requestId: body?.requestId }
              : {
                  chatId: id,
                  trigger,
                  messageId: message?.id,
                  metadata: message?.metadata,
                  text: message?.parts.find((part) => part.type === "text")
                    ?.text,
                },
        }
      },
      prepareReconnectToStreamRequest: ({ id, api, requestMetadata }) => {
        const resumeId =
          typeof requestMetadata === "string" ? requestMetadata : requestId
        return {
          api:
            resumeId && api === `${replyApi}/${id}/stream`
              ? `${replyApi}/${encodeURIComponent(resumeId)}/stream`
              : api,
        }
      },
    })
    return Object.assign(transport, { resumeStreamIsReplay: true })
  }, [chatId, requestId, getValues, reset])
  const {
    messages,
    setMessages,
    sendMessage,
    resumeStream,
    status,
    error,
    stop,
    regenerate,
    clearError,
  } = useChat<ChatMessage>({
    id: chatId,
    messages: initialMessages,
    resume: resumeOnMount,
    transport,
    throttle: 32,
    onError: (error) => {
      if (error instanceof ActiveReplyError)
        activeReplyConflict.current = error.conflict
      if (error.message === paidPlanRequired) showUpgradeToast()
    },
    onFinish: ({ isAbort, isError }) => {
      if (!isAbort && !isError) router.refresh()
    },
  })
  const isResponding = status === "submitted" || status === "streaming"
  useDesktopReplyStatus(isResponding)
  const latestUser = messages.findLast((message) => message.role === "user")
  const streamingMessage = status === "streaming" ? messages.at(-1) : undefined
  const showReplyProgress =
    isResponding &&
    !(
      streamingMessage?.role === "assistant" &&
      streamingMessage.parts.some((part) =>
        part.type === "text" ? part.text.length > 0 : isVisibleToolCall(part)
      )
    )
  const replyError =
    error instanceof ActiveReplyError || error?.message === paidPlanRequired
      ? undefined
      : error?.message

  async function sendOrResume(id: string, send: () => Promise<void>) {
    sending.current = true
    setRequestId(id)
    setNotice("")
    try {
      await send()
      const conflict = activeReplyConflict.current
      if (!conflict) return

      // The POST has settled and the saved transcript excludes the rejected turn.
      setMessages(conflict.messages)
      setRequestId(conflict.requestId)
      await resumeStream({ metadata: conflict.requestId })
    } finally {
      sending.current = false
      activeReplyConflict.current = undefined
    }
  }

  async function submit({ text }: { text: string }) {
    if (
      sending.current ||
      isResponding ||
      stopping ||
      (groupBots && !recipient)
    )
      return
    if (!checkPaidAccess()) return

    const id = crypto.randomUUID()
    await sendOrResume(id, () =>
      sendMessage({
        id,
        role: "user",
        parts: [{ type: "text", text }],
        metadata: recipient ? { botId: recipient.id } : undefined,
      })
    )
  }

  async function stopReply() {
    if (!requestId || stopping) return

    setStopping(true)
    try {
      const response = await fetch(
        `/api/chat/${chatId}/replies/${requestId}/stop`,
        {
          method: "POST",
        }
      )
      if (response.status === 409) return
      if (!response.ok) throw new Error("Could not stop the reply. Try again.")

      await stop()
      clearError()
      setNotice("Reply stopped.")
    } catch {
      setNotice("Could not stop the reply. Try again.")
    } finally {
      setStopping(false)
    }
  }

  async function retryReply() {
    if (!latestUser || isResponding || sending.current || stopping) return
    if (!checkPaidAccess()) return

    const id = crypto.randomUUID()
    await sendOrResume(id, () =>
      regenerate({ messageId: latestUser.id, body: { requestId: id } })
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0">
        <ConversationContent className="mx-auto w-full max-w-3xl gap-5 px-3 md:gap-8 md:px-4">
          {messages.length === 0 && <ConversationEmptyState />}
          {messages.map((message) => (
            <ChatMessageRow
              key={message.id}
              message={message}
              groupBots={groupBots}
              isAnimating={message.id === streamingMessage?.id}
            />
          ))}
          {showReplyProgress && (
            <p role="status" className="text-sm text-muted-foreground">
              {status === "submitted"
                ? "Waiting for a reply…"
                : "Reply in progress…"}
            </p>
          )}
        </ConversationContent>
        <ConversationScrollButton aria-label="Scroll to latest message" />
      </Conversation>

      <form
        className="mx-auto w-full max-w-3xl shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:p-4"
        onSubmit={(event) => void handleSubmit(submit)(event)}
      >
        <FieldGroup>
          <Field data-invalid={!!errors.text}>
            <FieldLabel htmlFor="chat-message" className="sr-only">
              Message
            </FieldLabel>
            <InputGroup>
              <InputGroupTextarea
                id="chat-message"
                placeholder="Type a message"
                className="max-h-[min(10rem,25dvh)] min-h-12 md:min-h-16"
                aria-invalid={!!errors.text}
                aria-describedby={
                  errors.text ? "chat-message-error" : undefined
                }
                {...register("text")}
              />
              <InputGroupAddon align="block-end" className="justify-end">
                {groupBots && (
                  <ChatBotSelector
                    bots={groupBots}
                    botId={recipient?.id}
                    onSelect={setBotId}
                  />
                )}
                {isResponding ? (
                  <InputGroupButton
                    type="button"
                    className="max-md:min-h-11"
                    disabled={stopping}
                    onClick={() => void stopReply()}
                  >
                    Stop
                  </InputGroupButton>
                ) : (
                  <InputGroupButton
                    type="submit"
                    className="max-md:min-h-11"
                    variant="default"
                    disabled={
                      isSubmitting ||
                      stopping ||
                      (groupBots !== undefined && !recipient)
                    }
                  >
                    Send
                  </InputGroupButton>
                )}
              </InputGroupAddon>
            </InputGroup>
            <FieldError id="chat-message-error" errors={[errors.text]} />
            {(notice || replyError) && (
              <div className="flex flex-wrap items-center gap-2 wrap-anywhere">
                <FieldError>{notice || replyError}</FieldError>
                {!isResponding && latestUser && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void retryReply()}
                  >
                    Retry
                  </Button>
                )}
              </div>
            )}
          </Field>
        </FieldGroup>
      </form>
    </div>
  )
}
