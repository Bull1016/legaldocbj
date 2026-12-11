"use client"

import "./globals.css"

// Remplace le layout racine en cas d'erreur dans celui-ci : doit fournir <html> et <body>.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="fr">
      <body className="bg-background font-sans text-foreground antialiased">
        <main id="contenu" className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
          <h1 className="text-2xl font-semibold">LegalDoc BJ est momentanément indisponible</h1>
          <p className="max-w-md text-sm text-muted-foreground">
            Une erreur inattendue s&apos;est produite. Réessayez dans quelques instants.
          </p>
          {error.digest && <p className="text-xs text-muted-foreground">Référence : {error.digest}</p>}
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Réessayer
          </button>
        </main>
      </body>
    </html>
  )
}
