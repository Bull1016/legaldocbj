"use client"

import { useState } from "react"
import Link from "next/link"
import { CheckCircle2, Loader2 } from "lucide-react"
import { confirmAccountDeletionAction } from "@/app/actions/account"
import { Button, buttonVariants } from "@/components/ui/button"
import { useHydrated } from "@/lib/use-hydrated"

/** Bouton de confirmation du lien reçu par e-mail : rien n'est supprimé avant ce clic. */
export function AccountDeletionConfirm({ token }: { token: string }) {
  const hydrated = useHydrated()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)

  async function confirm() {
    setLoading(true)
    setError("")
    const result = await confirmAccountDeletionAction(token)
    setLoading(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setDone(true)
  }

  if (done) {
    return (
      <div className="space-y-4">
        <p className="flex items-start gap-2 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          Votre compte a été supprimé. Un e-mail de confirmation vous a été envoyé.
        </p>
        {/* La session a été supprimée : l'accueil se rend déconnecté. */}
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Retour à l&apos;accueil
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button variant="destructive" onClick={confirm} disabled={!hydrated || loading}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Supprimer définitivement mon compte
        </Button>
        <Link href="/dashboard" className={buttonVariants({ variant: "ghost" })}>
          Annuler
        </Link>
      </div>
    </div>
  )
}
