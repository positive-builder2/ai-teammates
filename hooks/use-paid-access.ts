"use client"

import { useAuth } from "@clerk/nextjs"
import { useRouter } from "next/navigation"
import { useCallback } from "react"

import { toast } from "@/components/ui/toast"
import { paidPlan, paidPlanRequired } from "@/lib/billing"

export function usePaidAccess() {
  const { has, isSignedIn } = useAuth()
  const router = useRouter()

  const showUpgradeToast = useCallback(() => {
    const id = "pro-required"
    toast.add({
      id,
      type: "error",
      title: "Pro required",
      description: paidPlanRequired,
      actionProps: {
        children: "View plans",
        onClick: () => {
          toast.close(id)
          router.push("/pricing")
        },
      },
    })
  }, [router])

  const showUsageLimitToast = useCallback((message: string) => {
    const id = "usage-limit"
    toast.add({
      id,
      type: "error",
      title: "Usage limit reached",
      description: message,
      actionProps: {
        children: "View usage",
        onClick: () => {
          toast.close(id)
          router.push("/usage")
        },
      },
    })
  }, [router])

  function checkPaidAccess() {
    if (!isSignedIn || has({ plan: paidPlan })) return true
    showUpgradeToast()
    return false
  }

  return { checkPaidAccess, showUpgradeToast, showUsageLimitToast }
}
