"use client"

import { useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { authClient, authErrorMessage } from "@/lib/auth-client"
import { MailCheck } from "lucide-react"
import { useHydrated } from "@/lib/use-hydrated"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { Logo } from "@/components/brand"
import { toast } from "sonner"

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const requestedNext = searchParams.get("next")
  const next = requestedNext?.startsWith("/") && !requestedNext.startsWith("//")
    ? requestedNext
    : "/dashboard"
  const hydrated = useHydrated()
  const [loading, setLoading] = useState(false)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [twoFactorRequired, setTwoFactorRequired] = useState(false)
  const [twoFactorCode, setTwoFactorCode] = useState("")
  const [useBackupCode, setUseBackupCode] = useState(false)
  const [verificationSent, setVerificationSent] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      if (mode === "sign-up") {
        const { error } = await authClient.signUp.email({ email, password, name, callbackURL: next })
        if (error) throw new Error(authErrorMessage(error, "Inscription impossible"))
        // La vérification d'e-mail est obligatoire : pas de session avant le clic sur le lien.
        setVerificationSent(true)
        setLoading(false)
        return
      } else {
        const { data, error } = await authClient.signIn.email({ email, password, callbackURL: next })
        if (error) throw new Error(authErrorMessage(error, "Connexion impossible"))
        if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
          setTwoFactorRequired(true)
          setLoading(false)
          return
        }
      }
      router.push(next)
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Une erreur est survenue")
      setLoading(false)
    }
  }

  async function onVerifyTwoFactor(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const { error } = useBackupCode
        ? await authClient.twoFactor.verifyBackupCode({ code: twoFactorCode.trim(), trustDevice: false })
        : await authClient.twoFactor.verifyTotp({ code: twoFactorCode, trustDevice: false })
      if (error) throw new Error(authErrorMessage(error, "Code de vérification invalide"))
      router.push(next)
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Vérification impossible")
      setLoading(false)
    }
  }

  const isSignUp = mode === "sign-up"

  if (verificationSent) {
    return (
      <main id="contenu" className="flex min-h-dvh flex-col items-center justify-center bg-card/40 px-4 py-10">
        <Link href="/" className="mb-6" aria-label="Accueil">
          <Logo className="text-xl" />
        </Link>
        <Card className="w-full max-w-sm p-6 text-center sm:p-8">
          <MailCheck className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
          <h1 className="mt-4 font-serif text-2xl font-semibold text-balance">Vérifiez votre boîte mail</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Nous avons envoyé un lien de confirmation à <strong className="text-foreground">{email}</strong>. Cliquez
            dessus pour activer votre compte.
          </p>
          <Link href="/sign-in" className="mt-6 inline-block text-sm font-medium text-primary underline underline-offset-2">
            Retour à la connexion
          </Link>
        </Card>
      </main>
    )
  }

  if (twoFactorRequired) {
    return (
      <main id="contenu" className="flex min-h-dvh flex-col items-center justify-center bg-card/40 px-4 py-10">
        <Link href="/" className="mb-6" aria-label="Accueil">
          <Logo className="text-xl" />
        </Link>
        <Card className="w-full max-w-sm p-6 sm:p-8">
          <h1 className="font-serif text-2xl font-semibold text-balance">Vérification en deux étapes</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {useBackupCode
              ? "Saisissez l'un de vos codes de secours."
              : "Saisissez le code à six chiffres de votre application d'authentification."}
          </p>
          <form onSubmit={onVerifyTwoFactor} className="mt-6 flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="two-factor-code">{useBackupCode ? "Code de secours" : "Code de vérification"}</Label>
              {useBackupCode ? (
                <Input
                  id="two-factor-code"
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value.slice(0, 64))}
                  autoComplete="off"
                  required
                  autoFocus
                />
              ) : (
                <Input
                  id="two-factor-code"
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  required
                  autoFocus
                />
              )}
            </div>
            <Button
              type="submit"
              disabled={loading || (useBackupCode ? twoFactorCode.trim().length < 6 : twoFactorCode.length !== 6)}
              className="w-full"
            >
              {loading ? "Vérification…" : "Vérifier et se connecter"}
            </Button>
          </form>
          <button
            type="button"
            className="mt-4 text-sm text-primary underline underline-offset-2"
            onClick={() => {
              setUseBackupCode((v) => !v)
              setTwoFactorCode("")
            }}
          >
            {useBackupCode ? "Utiliser mon application d'authentification" : "Utiliser un code de secours"}
          </button>
        </Card>
      </main>
    )
  }

  return (
    <main id="contenu" className="flex min-h-dvh flex-col items-center justify-center bg-card/40 px-4 py-10">
      <Link href="/" className="mb-6" aria-label="Accueil">
        <Logo className="text-xl" />
      </Link>
      <Card className="w-full max-w-sm p-6 sm:p-8">
        <h1 className="font-serif text-2xl font-semibold text-balance">
          {isSignUp ? "Créer votre compte" : "Connexion à votre espace"}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {isSignUp
            ? "Accédez à vos démarches en quelques secondes."
            : "Retrouvez vos demandes et leur avancement."}
        </p>

        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
          {isSignUp && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Nom complet</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Marie Dupont"
                required
                autoComplete="name"
              />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Adresse e-mail</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="vous@exemple.fr"
              required
              autoComplete="email"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Mot de passe</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              minLength={isSignUp ? 10 : undefined}
              maxLength={128}
              autoComplete={isSignUp ? "new-password" : "current-password"}
            />
            {isSignUp ? (
              <p className="text-xs text-muted-foreground">Au moins 10 caractères.</p>
            ) : (
              <Link
                href="/mot-de-passe-oublie"
                className="self-end text-xs font-medium text-primary underline underline-offset-2"
              >
                Mot de passe oublié ?
              </Link>
            )}
          </div>

          <Button type="submit" disabled={loading || !hydrated} className="mt-1 w-full">
            {loading ? "Veuillez patienter…" : isSignUp ? "Créer mon compte" : "Se connecter"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          {isSignUp ? "Vous avez déjà un compte ? " : "Pas encore de compte ? "}
          <Link
            href={isSignUp ? "/sign-in" : "/sign-up"}
            className="font-medium text-primary underline underline-offset-2"
          >
            {isSignUp ? "Se connecter" : "Créer un compte"}
          </Link>
        </p>
      </Card>
    </main>
  )
}
