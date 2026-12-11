import type { Metadata } from "next"
import { SiteHeader } from "@/components/site-header"
import { Card } from "@/components/ui/card"
import { AccountDeletionConfirm } from "@/components/account-deletion-confirm"

export const metadata: Metadata = { title: "Suppression du compte", robots: { index: false } }

/**
 * Lien reçu par e-mail (lot H). La page n'efface rien à l'ouverture (un antivirus peut la
 * précharger) : la suppression demande un clic, qui revérifie le jeton côté serveur.
 */
export default async function AccountDeletionPage({ searchParams }: { searchParams: Promise<{ jeton?: string }> }) {
  const { jeton } = await searchParams

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main id="contenu" className="container mx-auto max-w-xl flex-1 px-4 py-10">
        <h1 className="font-serif text-3xl font-semibold">Suppression du compte</h1>
        <Card className="mt-6 space-y-4 p-6">
          {jeton ? (
            <>
              <p className="text-sm text-muted-foreground">
                Cette action est définitive. Vos réponses, pièces, documents livrés, messages, questions et entreprises
                seront effacés et votre identité anonymisée. Les reçus de paiement sont conservés 10 ans (obligation
                comptable).
              </p>
              <AccountDeletionConfirm token={jeton} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Lien incomplet. Recommencez depuis la page « Mes données » de votre espace.
            </p>
          )}
        </Card>
      </main>
    </div>
  )
}
