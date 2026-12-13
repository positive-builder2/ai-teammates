import { SignIn } from "@clerk/nextjs"
import Link from "next/link"
import { Suspense } from "react"

export default function SignInPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
      <Suspense>
        <SignIn />
      </Suspense>
      <Link href="/demo" className="text-sm underline underline-offset-4">
        View demo without signing in
      </Link>
    </main>
  )
}
