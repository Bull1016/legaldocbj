import type { Metadata } from "next"
import { ForgotPasswordForm } from "@/components/password-reset-forms"

export const metadata: Metadata = { title: "Mot de passe oublié — LegalDoc BJ" }

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />
}
