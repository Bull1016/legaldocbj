"use client"

import { useHydrated } from "@/lib/use-hydrated"
import { useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { authClient, authErrorMessage } from "@/lib/auth-client"
import { Logo } from "@/components/brand"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

function Shell({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <main id="contenu" className="flex min-h-dvh flex-col items-center justify-center bg-card/40 px-4 py-10">
      <Link href="/" className="mb-6" aria-label="Accueil">
        <Logo className="text-xl" />
      </Link>
      <Card className="w-full max-w-sm p-6 sm:p-8">
        <h1 className="font-serif text-2xl font-semibold text-balance">{title}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
        {children}
      </Card>
    </main>
  )
}

export function ForgotPasswordForm() {
  const hydrated = useHydrated()
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reinitialiser-mot-de-passe" })
    setLoading(false)
    // Réponse identique que le compte existe ou non (pas d'énumération des comptes).
    if (error?.status === 429) {
      toast.error(authErrorMessage(error, "Réessayez plus tard"))
      return
    }
    setSent(true)
  }

  if (sent) {
    return (
      <Shell
        title="Vérifiez votre boîte mail"
        description={`Si un compte existe pour ${email}, un lien de réinitialisation valable une heure vient d'être envoyé.`}
      >
        <Link href="/sign-in" className="mt-6 inline-block text-sm font-medium text-primary underline underline-offset-2">
          Retour à la connexion
        </Link>
      </Shell>
    )
  }

  return (
    <Shell title="Mot de passe oublié" description="Indiquez votre adresse e-mail : nous vous enverrons un lien de réinitialisation.">
      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Adresse e-mail</Label>
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </div>
        <Button type="submit" disabled={!hydrated || loading} className="w-full">
          {loading ? "Envoi…" : "Envoyer le lien"}
        </Button>
        <Link href="/sign-in" className="text-center text-sm text-muted-foreground underline underline-offset-2">
          Retour à la connexion
        </Link>
      </form>
    </Shell>
  )
}

export function ResetPasswordForm() {
  const hydrated = useHydrated()
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get("token")
  const linkError = searchParams.get("error")
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [loading, setLoading] = useState(false)

  if (!token || linkError) {
    return (
      <Shell title="Lien invalide" description="Ce lien de réinitialisation est invalide ou a expiré.">
        <Link
          href="/mot-de-passe-oublie"
          className="mt-6 inline-block text-sm font-medium text-primary underline underline-offset-2"
        >
          Demander un nouveau lien
        </Link>
      </Shell>
    )
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (password !== confirmation) {
      toast.error("Les deux mots de passe ne correspondent pas.")
      return
    }
    setLoading(true)
    const { error } = await authClient.resetPassword({ newPassword: password, token: token! })
    setLoading(false)
    if (error) {
      toast.error(authErrorMessage(error, "Réinitialisation impossible"))
      return
    }
    toast.success("Mot de passe modifié. Vous pouvez vous connecter.")
    router.push("/sign-in")
  }

  return (
    <Shell title="Nouveau mot de passe" description="Choisissez un mot de passe d'au moins 10 caractères.">
      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Nouveau mot de passe</Label>
          <Input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="confirmation">Confirmation</Label>
          <Input
            id="confirmation"
            type="password"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            required
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
          />
        </div>
        <Button type="submit" disabled={!hydrated || loading} className="w-full">
          {loading ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </form>
    </Shell>
  )
}
