"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

export function ResetCountdown({ end, now }: { end: number; now: number }) {
  const router = useRouter()
  const [remaining, setRemaining] = useState(Math.max(0, end - now))

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = Math.max(0, end - Date.now())
      setRemaining(next)
      if (next === 0) {
        window.clearInterval(timer)
        router.refresh()
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [end, router])

  const minutes = Math.ceil(remaining / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  return (
    <time
      dateTime={new Date(end).toISOString()}
      className="font-medium tabular-nums"
    >
      {remaining === 0
        ? "Resetting…"
        : `Resets in ${days ? `${days}d ` : ""}${hours ? `${hours}h ` : ""}${minutes % 60}m`}
    </time>
  )
}
