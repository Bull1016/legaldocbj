import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { getSessionUser } from "@/lib/session"
import { AuthForm } from "@/components/auth-form"

export const metadata: Metadata = {
  title: "Créer un compte",
  robots: { index: false, follow: true },
}

export default async function SignUpPage() {
  const user = await getSessionUser()
  if (user) redirect("/dashboard")
  return (
    <Suspense>
      <AuthForm mode="sign-up" />
    </Suspense>
  )
}
