"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { PlusIcon, ShuffleIcon } from "lucide-react"
import { nanoid } from "nanoid"
import { useRouter } from "next/navigation"
import {
  type ComponentProps,
  type ReactElement,
  useId,
  useRef,
  useState,
  useTransition,
} from "react"
import { useForm, useWatch } from "react-hook-form"

import { createBot, deleteBot, updateBot } from "@/actions/bot"
import { ChatAvatar } from "@/components/chat-avatar"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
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
  FieldDescription,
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

function DeleteBotDialog({
  bot,
  disabled,
  onDeleted,
}: {
  bot: { id: string; name: string }
  disabled: boolean
  onDeleted: () => void
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()
  const [isDeleting, startDelete] = useTransition()
  const cancelRef = useRef<HTMLButtonElement>(null)

  function confirmDelete() {
    setError(undefined)
    startDelete(async () => {
      try {
        const result = await deleteBot(bot.id)
        if (!result.ok) {
          setError(result.error)
          return
        }

        setOpen(false)
        onDeleted()
        router.replace("/")
      } catch {
        setError("Could not delete the bot. Try again.")
      }
    })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen, event) => {
        if (isDeleting) {
          event.cancel()
          return
        }
        if (nextOpen) setError(undefined)
        setOpen(nextOpen)
      }}
    >
      <AlertDialogTrigger
        disabled={disabled}
        render={
          <Button type="button" variant="destructive" className="mr-auto" />
        }
      >
        Delete bot
      </AlertDialogTrigger>
      <AlertDialogContent initialFocus={cancelRef} aria-busy={isDeleting}>
        <AlertDialogHeader className="min-w-0 wrap-anywhere">
          <AlertDialogTitle>Delete {bot.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes the bot and its direct chats.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <FieldError>{error}</FieldError>
        <AlertDialogFooter>
          <AlertDialogCancel
            ref={cancelRef}
            type="button"
            disabled={isDeleting}
          >
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant="destructive"
            disabled={isDeleting}
            onClick={confirmDelete}
          >
            {isDeleting && <Spinner data-icon="inline-start" />}
            Delete bot
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function BotDialog({
  bot,
  trigger,
  handle,
  finalFocus,
}: {
  bot?: CreateBotInput & { id: string }
  trigger?: ReactElement
  handle?: ComponentProps<typeof Dialog>["handle"]
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"]
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const initialValues = bot
    ? {
        name: bot.name,
        job: bot.job,
        instructions: bot.instructions ?? "",
        avatar: bot.avatar,
      }
    : defaultValues
  const form = useForm<CreateBotInput>({
    resolver: zodResolver(createBotSchema),
    defaultValues: initialValues,
  })
  const { errors, isSubmitting } = form.formState
  const [avatar, job] = useWatch({
    control: form.control,
    name: ["avatar", "job"],
  })

  const submit = form.handleSubmit(async (values) => {
    try {
      const result = bot
        ? await updateBot(bot.id, values)
        : await createBot(values)
      if (result.ok) {
        setOpen(false)
      } else {
        form.setError("root", { message: result.error })
      }
    } catch {
      form.setError("root", {
        message: `Could not ${bot ? "update" : "create"} the bot. Try again.`,
      })
    }
  })

  return (
    <Dialog
      handle={handle}
      open={open}
      onOpenChange={(nextOpen) => {
        if (isSubmitting) return
        if (nextOpen) {
          form.reset(
            bot ? initialValues : { ...defaultValues, avatar: nanoid() }
          )
        }
        setOpen(nextOpen)
      }}
    >
      {!handle && (
        <DialogTrigger
          render={
            trigger ?? (
              <Button type="button" variant="secondary">
                <PlusIcon data-icon="inline-start" aria-hidden="true" />
                Create a new bot
              </Button>
            )
          }
        />
      )}
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[min(33rem,calc(100%-2rem))] overflow-y-auto sm:max-w-none"
        finalFocus={finalFocus}
      >
        <DialogHeader>
          <DialogTitle>{bot ? "Edit bot" : "New bot"}</DialogTitle>
          <DialogDescription>
            {bot
              ? "Update the bot’s face, name, job, or instructions."
              : "Give it a face, a name, and a job to do."}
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

          <FieldGroup className="gap-5">
            <Field
              orientation="horizontal"
              className="items-start"
              data-invalid={!!errors.avatar}
            >
              <ChatAvatar seed={avatar} className="size-14" />
              <div className="min-w-0 flex-1">
                <FieldLabel htmlFor={`${id}-shuffle`}>Face</FieldLabel>
                <FieldDescription id={`${id}-avatar-help`}>
                  Shuffle until you find one you like.
                </FieldDescription>
                <FieldError
                  id={`${id}-avatar-error`}
                  errors={[errors.avatar]}
                />
              </div>
              <Button
                id={`${id}-shuffle`}
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting}
                aria-label="Shuffle face"
                aria-invalid={!!errors.avatar}
                aria-describedby={
                  errors.avatar ? `${id}-avatar-error` : `${id}-avatar-help`
                }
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
            </Field>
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

          <DialogFooter className="flex-row flex-wrap justify-end">
            {bot && (
              <DeleteBotDialog
                bot={bot}
                disabled={isSubmitting}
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
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Spinner data-icon="inline-start" />}
              {bot ? "Save changes" : "Create bot"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
