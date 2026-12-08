"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useId, useState, type ComponentProps } from "react"
import { Controller, useForm } from "react-hook-form"

import { createGroupChat } from "@/actions/chat"
import { ChatAvatar } from "@/components/chat-avatar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import {
  createGroupChatSchema,
  type CreateGroupChatInput,
} from "@/lib/db/group-chat-validation"
import type { getUserBots } from "@/queries/bot"

const defaultValues: CreateGroupChatInput = { name: "", botIds: [] }

export function GroupChatDialog({
  bots,
  handle,
  finalFocus,
}: {
  bots: Awaited<ReturnType<typeof getUserBots>>
  handle: ComponentProps<typeof Dialog>["handle"]
  finalFocus: ComponentProps<typeof DialogContent>["finalFocus"]
}) {
  const router = useRouter()
  const id = useId()
  const [open, setOpen] = useState(false)
  const form = useForm<CreateGroupChatInput>({
    defaultValues,
    resolver: zodResolver(createGroupChatSchema),
  })
  const { errors, isSubmitting } = form.formState

  async function submit(values: CreateGroupChatInput) {
    form.clearErrors("root")
    try {
      const result = await createGroupChat(values)
      if (!result.chatId) {
        form.setError("root", { message: result.error })
        return
      }
      setOpen(false)
      router.push(`/chats/${result.chatId}`)
    } catch {
      form.setError("root", {
        message: "Could not create the group chat. Try again.",
      })
    }
  }

  return (
    <Dialog
      handle={handle}
      open={open}
      onOpenChange={(nextOpen, event) => {
        if (isSubmitting) {
          event.cancel()
          return
        }
        if (nextOpen) form.reset(defaultValues)
        setOpen(nextOpen)
      }}
    >
      <DialogContent
        finalFocus={finalFocus}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <form
          onSubmit={form.handleSubmit(submit)}
          className="flex min-w-0 flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>Create a group chat</DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor={`${id}-name`}>Group name</FieldLabel>
              <Input
                id={`${id}-name`}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? `${id}-name-error` : undefined}
                {...form.register("name")}
              />
              <FieldError id={`${id}-name-error`} errors={[errors.name]} />
            </Field>
            <Controller
              name="botIds"
              control={form.control}
              render={({ field, fieldState }) => (
                <FieldSet
                  aria-invalid={fieldState.invalid}
                  aria-describedby={
                    fieldState.invalid ? `${id}-members-error` : undefined
                  }
                >
                  <FieldLegend variant="label">Bots</FieldLegend>
                  {bots.length < 2 && (
                    <p className="text-sm text-muted-foreground">
                      Create at least two bots to start a group chat.
                    </p>
                  )}
                  <FieldGroup className="max-h-56 gap-1 overflow-y-auto p-1">
                    {bots.map((bot, index) => (
                      <Field
                        key={bot.id}
                        orientation="horizontal"
                        data-invalid={fieldState.invalid}
                      >
                        <Checkbox
                          id={`${id}-bot-${bot.id}`}
                          ref={index === 0 ? field.ref : undefined}
                          checked={field.value.includes(bot.id)}
                          onBlur={field.onBlur}
                          onCheckedChange={(checked) =>
                            field.onChange(
                              checked
                                ? [...field.value, bot.id]
                                : field.value.filter(
                                    (botId) => botId !== bot.id
                                  )
                            )
                          }
                          aria-invalid={fieldState.invalid}
                          aria-describedby={
                            fieldState.invalid
                              ? `${id}-members-error`
                              : undefined
                          }
                        />
                        <FieldLabel
                          htmlFor={`${id}-bot-${bot.id}`}
                          className="min-w-0"
                        >
                          <ChatAvatar seed={bot.avatar} className="size-6" />
                          <span className="truncate">{bot.name}</span>
                        </FieldLabel>
                      </Field>
                    ))}
                  </FieldGroup>
                  <FieldError
                    id={`${id}-members-error`}
                    errors={[fieldState.error]}
                  />
                </FieldSet>
              )}
            />
            <FieldError>{errors.root?.message}</FieldError>
          </FieldGroup>
          <DialogFooter>
            <DialogClose
              render={
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                />
              }
            >
              Cancel
            </DialogClose>
            <Button type="submit" disabled={isSubmitting || bots.length < 2}>
              {isSubmitting && <Spinner data-icon="inline-start" />}
              Create group chat
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
