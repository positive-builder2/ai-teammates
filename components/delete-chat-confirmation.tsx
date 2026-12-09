"use client"

import { useRouter } from "next/navigation"
import { useRef, useState, useTransition } from "react"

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
import { FieldError } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"

export function DeleteChatConfirmation({
  entity,
  name,
  description,
  onDelete,
  disabled,
  onDeleted,
}: {
  entity: "bot" | "group chat"
  name: string
  description: string
  onDelete: () => Promise<{ ok: true } | { ok: false; error: string }>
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
        const result = await onDelete()
        if (!result.ok) {
          setError(result.error)
          return
        }

        setOpen(false)
        onDeleted()
        router.replace("/")
      } catch {
        setError(`Could not delete the ${entity}. Try again.`)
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
        Delete {entity}
      </AlertDialogTrigger>
      <AlertDialogContent initialFocus={cancelRef} aria-busy={isDeleting}>
        <AlertDialogHeader className="min-w-0 wrap-anywhere">
          <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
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
            Delete {entity}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
