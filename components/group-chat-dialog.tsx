"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useId, useState, type ComponentProps, type ReactElement } from "react"
import { Controller, useForm } from "react-hook-form"

import {
  createGroupChat,
  deleteGroupChat,
  updateGroupChat,
} from "@/actions/chat"
import { usePaidAccess } from "@/hooks/use-paid-access"
import { paidPlanRequired } from "@/lib/billing"
import { ChatAvatar } from "@/components/chat-avatar"
import { DeleteChatConfirmation } from "@/components/delete-chat-confirmation"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
  type GroupChatInput,
  updateGroupChatSchema,
} from "@/lib/db/group-chat-validation"
import type { getUserBots } from "@/queries/bot"

export function GroupChatDialog({
  bots,
  group,
  trigger,
  handle,
  finalFocus,
}: {
  bots: Awaited<ReturnType<typeof getUserBots>>
  group?: { id: string; name: string | null; botIds: string[] }
  trigger?: ReactElement
  handle?: ComponentProps<typeof Dialog>["handle"]
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"]
}) {
  const router = useRouter()
  const { checkPaidAccess, showUpgradeToast } = usePaidAccess()
  const id = useId()
  const [open, setOpen] = useState(false)
  const needsMoreBots = !group && bots.length < 2
  const defaultValues: GroupChatInput = {
    name: group?.name ?? "",
    botIds: group?.botIds ?? [],
  }
  const form = useForm<GroupChatInput>({
    defaultValues,
    resolver: zodResolver(
      group ? updateGroupChatSchema : createGroupChatSchema
    ),
  })
  const { errors, isSubmitting } = form.formState

  async function submit(values: GroupChatInput) {
    if (!checkPaidAccess()) {
      setOpen(false)
      return
    }
    form.clearErrors("root")
    try {
      const result = group
        ? await updateGroupChat(group.id, values)
        : await createGroupChat(values)
      if (!result.chatId) {
        if (result.error === paidPlanRequired) {
          setOpen(false)
          showUpgradeToast()
          return
        }
        form.setError("root", { message: result.error })
        return
      }
      setOpen(false)
      if (!group) router.push(`/chats/${result.chatId}`)
    } catch {
      form.setError("root", {
        message: group
          ? "Could not update the group chat. Try again."
          : "Could not create the group chat. Try again.",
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
        if (nextOpen && !group && !checkPaidAccess()) {
          event.cancel()
          return
        }
        if (nextOpen) form.reset(defaultValues)
        setOpen(nextOpen)
      }}
    >
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent
        finalFocus={finalFocus}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <form
          onSubmit={form.handleSubmit(submit)}
          className="flex min-w-0 flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>
              {group ? "Edit group chat" : "Create a group chat"}
            </DialogTitle>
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
                  {needsMoreBots ? (
                    <p className="text-sm text-muted-foreground">
                      Create at least two bots to start a group chat.
                    </p>
                  ) : (
                    bots.length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        No bots available. Create a bot to add it to this group.
                      </p>
                    )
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
                          onCheckedChange={(checked) => {
                            field.onChange(
                              checked
                                ? [...field.value, bot.id]
                                : field.value.filter(
                                    (botId) => botId !== bot.id
                                  )
                            )
                          }}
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
          <DialogFooter className="flex-row flex-wrap justify-end">
            {group && (
              <DeleteChatConfirmation
                entity="group chat"
                name={group.name ?? "this group chat"}
                description="This permanently deletes the group chat and its messages. Your bots stay available."
                disabled={isSubmitting}
                onDelete={() => deleteGroupChat(group.id)}
                onDeleted={() => setOpen(false)}
              />
            )}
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
            <Button type="submit" disabled={isSubmitting || needsMoreBots}>
              {isSubmitting && <Spinner data-icon="inline-start" />}
              {group ? "Save changes" : "Create group chat"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
