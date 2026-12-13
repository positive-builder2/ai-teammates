"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"

import { Button } from "@/components/ui/button"

export function DatabaseUnavailable() {
  const router = useRouter()
  const [isRetrying, startTransition] = useTransition()

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="space-y-3 text-center">
        <h1 className="text-lg font-semibold">Dashboard unavailable</h1>
        <p className="text-sm text-muted-foreground">
          We couldn’t connect to the database. Try again in a moment.
        </p>
        <Button
          type="button"
          disabled={isRetrying}
          onClick={() => startTransition(() => router.refresh())}
        >
          {isRetrying ? "Retrying…" : "Try again"}
        </Button>
      </div>
    </main>
  )
}
