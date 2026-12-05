"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PlusIcon, ShuffleIcon } from "lucide-react"
import { nanoid } from "nanoid"
import { type ComponentProps, useId, useState } from "react"
import { useForm, useWatch } from "react-hook-form"

import { createBot } from "@/actions/bot"
import { ChatAvatar } from "@/components/chat-avatar"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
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
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { createBotSchema, type CreateBotInput } from "@/lib/db/bot-validation"

const presets = [
  "Research assistant",
  "Code reviewer",
  "Writing editor",
  "Tutor",
]
const details = [
  { name: "name", label: "Name", placeholder: "Ada" },
  { name: "job", label: "Job", placeholder: "Research assistant" },
] as const
const defaultValues = { name: "", job: "", instructions: "", avatar: "" }

export function BotDialog({
  handle,
  finalFocus,
}: {
  handle?: ComponentProps<typeof Dialog>["handle"]
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"]
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const form = useForm<CreateBotInput>({
    resolver: zodResolver(createBotSchema),
    defaultValues,
  })
  const { errors, isSubmitting } = form.formState
  const [avatar, job] = useWatch({
    control: form.control,
    name: ["avatar", "job"],
  })

  const submit = form.handleSubmit(async (values) => {
    try {
      const result = await createBot(values)
      if (result.ok) {
        setOpen(false)
      } else {
        form.setError("root", { message: result.error })
      }
    } catch {
      form.setError("root", { message: "Could not create the bot. Try again." })
    }
  })

  return (
    <Dialog
      handle={handle}
      open={open}
      onOpenChange={(nextOpen) => {
        if (isSubmitting) return
        if (nextOpen) form.reset({ ...defaultValues, avatar: nanoid() })
        setOpen(nextOpen)
      }}
    >
      {!handle && (
        <DialogTrigger render={<Button type="button" variant="secondary" />}>
          <PlusIcon data-icon="inline-start" aria-hidden="true" />
          Create a new bot
        </DialogTrigger>
      )}
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[min(33rem,calc(100%-2rem))] overflow-y-auto sm:max-w-none"
        finalFocus={finalFocus}
      >
        <DialogHeader>
          <DialogTitle>New bot</DialogTitle>
          <DialogDescription>
            Give it a face, a name, and a job to do.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={submit}
          noValidate
          aria-busy={isSubmitting}
          className="flex min-w-0 flex-col gap-4"
        >
          <ToggleGroup
            aria-label="Job presets"
            className="flex-wrap"
            size="sm"
            variant="outline"
            value={presets.includes(job) ? [job] : []}
            onValueChange={([preset]) =>
              form.setValue("job", preset ?? "", {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
            disabled={isSubmitting}
          >
            {presets.map((preset) => (
              <ToggleGroupItem
                key={preset}
                value={preset}
                className="rounded-full"
              >
                {preset}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <div className="flex items-start gap-2">
            <ChatAvatar seed={avatar} className="size-14" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">Face</p>
              <p className="text-muted-foreground">
                Shuffle until you find one you like.
              </p>
              <FieldError errors={[errors.avatar]} />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={() =>
                form.setValue("avatar", nanoid(), {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
            >
              <ShuffleIcon data-icon="inline-start" aria-hidden="true" />
              Shuffle
            </Button>
          </div>

          <FieldGroup className="gap-5 pt-2">
            {details.map(({ name, label, placeholder }) => {
              const fieldId = `${id}-${name}`
              return (
                <Field key={name} data-invalid={!!errors[name]}>
                  <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
                  <Input
                    {...form.register(name)}
                    id={fieldId}
                    placeholder={placeholder}
                    required
                    disabled={isSubmitting}
                    aria-invalid={!!errors[name]}
                    aria-describedby={
                      errors[name] ? `${fieldId}-error` : undefined
                    }
                  />
                  <FieldError id={`${fieldId}-error`} errors={[errors[name]]} />
                </Field>
              )
            })}
            <Field data-invalid={!!errors.instructions}>
              <FieldLabel htmlFor={`${id}-instructions`}>
                How it should work
              </FieldLabel>
              <Textarea
                {...form.register("instructions")}
                id={`${id}-instructions`}
                className="min-h-24"
                placeholder="Answer briefly, cite sources, and ask before running anything destructive."
                disabled={isSubmitting}
                aria-invalid={!!errors.instructions}
                aria-describedby={
                  errors.instructions ? `${id}-instructions-error` : undefined
                }
              />
              <FieldError
                id={`${id}-instructions-error`}
                errors={[errors.instructions]}
              />
            </Field>
          </FieldGroup>
          <FieldError errors={[errors.root]} />

          <DialogFooter className="flex-row justify-end">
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
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Spinner data-icon="inline-start" />}
              Create bot
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
