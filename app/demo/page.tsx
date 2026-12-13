import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"

import groupChat from "@/assets/screenshots/group-chat-setup.png"
import teammateSetup from "@/assets/screenshots/teammate-creation.png"
import usage from "@/assets/screenshots/usage-pro-test.png"
import { buttonVariants } from "@/components/ui/button"

export const metadata: Metadata = {
  title: "AI Teammates demo",
  description: "Teammate setup, group chat, and usage screenshots.",
}

const screenshots = [
  {
    title: "Teammate setup",
    description: "Choose a name, job, and instructions for a teammate.",
    image: teammateSetup,
    alt: "New bot form with a name, job, and research instructions",
  },
  {
    title: "Group chat setup",
    description: "Choose at least two teammates for a group conversation.",
    image: groupChat,
    alt: "Group chat dialog asking for a name and at least two bots",
  },
  {
    title: "Pro usage",
    description: "Token, runtime, and sandbox allowances on a test plan.",
    image: usage,
    alt: "Usage screen with three allowance counters and a reset countdown",
  },
]

export default function DemoPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8 sm:py-12">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            AI Teammates demo
          </h1>
          <p className="text-sm text-muted-foreground">
            Browse product screenshots without signing in.
          </p>
        </div>
        <Link
          href="/sign-in"
          className={buttonVariants({ variant: "outline" })}
        >
          Sign in
        </Link>
      </header>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {screenshots.map(({ title, description, image, alt }) => (
          <figure
            key={title}
            className="overflow-hidden rounded-xl border bg-card"
          >
            <a
              href={image.src}
              aria-label={`Open full-size ${title.toLowerCase()} screenshot`}
              className="block border-b focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              <Image
                src={image}
                alt={alt}
                unoptimized
                className="h-auto w-full"
              />
            </a>
            <figcaption className="space-y-1 p-4">
              <h2 className="font-medium">{title}</h2>
              <p className="text-sm text-muted-foreground">{description}</p>
            </figcaption>
          </figure>
        ))}
      </div>
    </main>
  )
}
