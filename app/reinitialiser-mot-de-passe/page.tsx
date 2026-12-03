import type { Metadata } from "next"
import { Suspense } from "react"
import { ResetPasswordForm } from "@/components/password-reset-forms"

export const metadata: Metadata = { title: "Nouveau mot de passe — LegalDoc BJ" }

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  )
}
