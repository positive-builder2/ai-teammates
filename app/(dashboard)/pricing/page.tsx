import { PricingTable } from "@clerk/nextjs"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Pricing" }

export default function PricingPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl min-w-0 flex-1 flex-col gap-6 px-4 py-8 sm:gap-8 sm:px-6 sm:py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Pricing</h1>
        <p className="text-muted-foreground">
          Pro gives you access to all bot and sandbox features.
        </p>
      </header>
      <PricingTable for="user" newSubscriptionRedirectUrl="/" />
    </main>
  )
}
