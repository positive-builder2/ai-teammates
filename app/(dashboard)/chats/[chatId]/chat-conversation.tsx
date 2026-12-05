"use client"

import { useChat } from "@ai-sdk/react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"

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

const messageSchema = z.object({
  text: z.string().trim().min(1, "Enter a message."),
})

export function ChatConversation({ chatId }: { chatId: string }) {
  const { messages, sendMessage, status, error, stop, regenerate } = useChat({
    id: chatId,
  })
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(messageSchema),
    defaultValues: { text: "" },
  })
  const isResponding = status === "submitted" || status === "streaming"

  const submit = handleSubmit(async ({ text }) => {
    reset()
    await sendMessage({ text })
  })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0">
        <ConversationContent className="mx-auto max-w-3xl">
          {messages.length === 0 && <ConversationEmptyState />}
          {messages.map((message) => {
            const text = message.parts
              .filter((part) => part.type === "text")
              .map((part) => part.text)
              .join("")

            if (!text) return null

            return (
              <Message key={message.id} from={message.role}>
                <MessageContent>
                  {message.role === "assistant" ? (
                    <MessageResponse
                      isAnimating={
                        status === "streaming" &&
                        message.id === messages.at(-1)?.id
                      }
                    >
                      {text}
                    </MessageResponse>
                  ) : (
                    <p className="wrap-break-word whitespace-pre-wrap">
                      {text}
                    </p>
                  )}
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

      <form className="mx-auto w-full max-w-3xl shrink-0 p-4" onSubmit={submit}>
        <FieldGroup>
          <Field data-invalid={!!errors.text}>
            <FieldLabel htmlFor="chat-message" className="sr-only">
              Message
            </FieldLabel>
            <InputGroup>
              <InputGroupTextarea
                id="chat-message"
                placeholder="Type a message"
                className="max-h-40"
                aria-invalid={!!errors.text}
                aria-describedby={
                  errors.text ? "chat-message-error" : undefined
                }
                {...register("text")}
              />
              <InputGroupAddon align="block-end" className="justify-end">
                {isResponding ? (
                  <InputGroupButton type="button" onClick={() => void stop()}>
                    Stop
                  </InputGroupButton>
                ) : (
                  <InputGroupButton
                    type="submit"
                    variant="default"
                    disabled={isSubmitting}
                  >
                    Send
                  </InputGroupButton>
                )}
              </InputGroupAddon>
            </InputGroup>
            <FieldError id="chat-message-error" errors={[errors.text]} />
            {error && (
              <div className="flex items-center gap-2">
                <FieldError>{error.message}</FieldError>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void regenerate()}
                >
                  Retry
                </Button>
              </div>
            )}
          </Field>
        </FieldGroup>
      </form>
    </div>
  )
}
