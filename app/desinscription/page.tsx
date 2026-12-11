import type { Metadata } from "next"
import Link from "next/link"
import { MailX, MailCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { SiteHeader } from "@/components/site-header"
import { z } from "zod"

export const metadata: Metadata = { title: "Désinscription des rappels", robots: { index: false } }

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; fait?: string; erreur?: string }>
}) {
  const { token, fait, erreur } = await searchParams
  const validToken = token && z.uuid().safeParse(token).success ? token : null

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="contenu" className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-12">
        <Card className="w-full p-8 text-center">
          {fait ? (
            <>
              <MailCheck className="mx-auto h-10 w-10 text-success" aria-hidden="true" />
              <h1 className="mt-4 font-serif text-2xl font-semibold">Désinscription confirmée</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Vous ne recevrez plus de rappels pour vos démarches non finalisées. Les e-mails liés à vos demandes en cours
                (paiement, avancement, documents) continuent de vous être envoyés.
              </p>
            </>
          ) : validToken && !erreur ? (
            <>
              <MailX className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
              <h1 className="mt-4 font-serif text-2xl font-semibold">Ne plus recevoir de rappels</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Confirmez pour ne plus être relancé au sujet des démarches commencées mais non finalisées.
              </p>
              {/* Envoi HTML natif : fonctionne sans JavaScript. */}
              <form method="post" action={`/api/unsubscribe?token=${validToken}`} className="mt-6">
                <Button type="submit">Me désinscrire des rappels</Button>
              </form>
            </>
          ) : (
            <>
              <MailX className="mx-auto h-10 w-10 text-destructive" aria-hidden="true" />
              <h1 className="mt-4 font-serif text-2xl font-semibold">Lien invalide</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Ce lien de désinscription n&apos;est pas valide. Utilisez le lien du dernier e-mail reçu.
              </p>
            </>
          )}
          <Link href="/" className="mt-6 inline-block text-sm font-medium text-primary underline underline-offset-2">
            Retour à l&apos;accueil
          </Link>
        </Card>
      </main>
    </div>
  )
}
