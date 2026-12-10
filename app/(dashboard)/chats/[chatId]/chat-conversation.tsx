"use client"

import { useChat } from "@ai-sdk/react"
import { WorkflowChatTransport } from "@ai-sdk/workflow/client"
import { zodResolver } from "@hookform/resolvers/zod"
import { getToolName, isToolUIPart } from "ai"
import { useRouter } from "next/navigation"
import { useMemo, useRef, useState } from "react"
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
import { chatMessageSchema, type ChatMessage } from "@/lib/chat-message"

export function ChatConversation({
  chatId,
  groupBots,
  initialMessages,
  pendingRequestId,
  initialReplyStatus,
}: {
  chatId: string
  groupBots?: { id: string; name: string; avatar: string }[]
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
      prepareReconnectToStreamRequest: ({ id, api }) => ({
        api:
          requestId && api === `${replyApi}/${id}/stream`
            ? `${replyApi}/${requestId}/stream`
            : api,
      }),
    })
    return Object.assign(transport, { resumeStreamIsReplay: true })
  }, [chatId, requestId, getValues, reset])
  const { messages, sendMessage, status, error, stop, regenerate, clearError } =
    useChat<ChatMessage>({
      id: chatId,
      messages: initialMessages,
      resume: resumeOnMount,
      transport,
      onError: (error) => {
        if (error.message === paidPlanRequired) showUpgradeToast()
      },
      onFinish: ({ isAbort, isError }) => {
        if (!isAbort && !isError) router.refresh()
      },
    })
  const isResponding = status === "submitted" || status === "streaming"
  const latestUser = messages.findLast((message) => message.role === "user")
  const replyError =
    error?.message === paidPlanRequired ? undefined : error?.message

  async function submit({ text }: { text: string }) {
    if (
      sending.current ||
      isResponding ||
      stopping ||
      (groupBots && !recipient)
    )
      return
    if (!checkPaidAccess()) return

    sending.current = true
    const id = crypto.randomUUID()
    setRequestId(id)
    setNotice("")
    try {
      await sendMessage({
        id,
        role: "user",
        parts: [{ type: "text", text }],
        metadata: recipient ? { botId: recipient.id } : undefined,
      })
    } finally {
      sending.current = false
    }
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

    sending.current = true
    const id = crypto.randomUUID()
    setRequestId(id)
    setNotice("")
    try {
      await regenerate({ messageId: latestUser.id, body: { requestId: id } })
    } finally {
      sending.current = false
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0">
        <ConversationContent className="mx-auto w-full max-w-3xl gap-5 px-3 md:gap-8 md:px-4">
          {messages.length === 0 && <ConversationEmptyState />}
          {messages.map((message) => {
            const text = message.parts
              .filter((part) => part.type === "text")
              .map((part) => part.text)
              .join("\n\n")

            const hasVisibleCalls = message.parts.some(
              (part) =>
                isToolUIPart(part) && getToolName(part) !== "view_screen"
            )
            if (!text && !hasVisibleCalls) return null
            const author = groupBots?.find(
              (bot) => bot.id === message.metadata?.botId
            )

            return (
              <Message
                key={message.id}
                from={message.role}
                className="max-md:max-w-full"
              >
                <MessageContent>
                  {message.role === "assistant" && author && (
                    <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
                      <ChatAvatar seed={author.avatar} className="size-5" />
                      <span className="min-w-0 wrap-anywhere">
                        {author.name}
                      </span>
                    </div>
                  )}
                  {message.role === "assistant" && (
                    <ChatToolCalls parts={message.parts} />
                  )}
                  {text &&
                    (message.role === "assistant" ? (
                      <MessageResponse
                        className="wrap-anywhere"
                        isAnimating={
                          status === "streaming" &&
                          message.id === messages.at(-1)?.id
                        }
                      >
                        {text}
                      </MessageResponse>
                    ) : (
                      <p className="wrap-anywhere whitespace-pre-wrap">
                        {text}
                      </p>
                    ))}
                </MessageContent>
              </Message>
            )
          })}
          {status === "submitted" && (
            <p className="text-sm text-muted-foreground">
              Waiting for a reply…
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
