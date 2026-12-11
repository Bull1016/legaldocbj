"use client"

import { useEffect } from "react"
import Link from "next/link"
import { AlertTriangle } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // Exception à la règle « logger.* » : composant client, `logger` est côté serveur. Les erreurs
    // serveur sont déjà journalisées par `instrumentation.ts` ; celle-ci n'apparaît que dans le navigateur.
    console.error(error)
  }, [error])

  return (
    <main id="contenu" className="flex min-h-[60dvh] flex-col items-center justify-center gap-6 px-4 text-center">
      <AlertTriangle className="h-12 w-12 text-warning" aria-hidden="true" />
      <div className="space-y-2">
        <h1 className="font-serif text-2xl font-semibold">Une erreur est survenue</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          Le service rencontre un problème temporaire. Réessayez dans quelques instants.
        </p>
        {error.digest && <p className="text-xs text-muted-foreground">Référence : {error.digest}</p>}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Réessayer</Button>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Accueil
        </Link>
      </div>
    </main>
  )
}
