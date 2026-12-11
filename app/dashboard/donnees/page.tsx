import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Download } from "lucide-react"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { AccountDeletionForm } from "@/components/account-deletion-form"
import { findDeletionBlocker } from "@/lib/account-deletion"
import { getSessionUser } from "@/lib/session"

export const metadata: Metadata = { title: "Mes données", robots: { index: false } }
export const dynamic = "force-dynamic"

/** Export et suppression du compte (lot H, droits APDP). */
export default async function MyDataPage() {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard/donnees")
  const blocker = await findDeletionBlocker(user.id)

  return (
    <DashboardShell user={user} nav={clientNav} title="Mes données">
      <Card className="space-y-3 p-6">
        <h2 className="font-serif text-xl font-semibold">Télécharger mes données</h2>
        <p className="text-sm text-muted-foreground">
          Une archive ZIP contenant votre profil, vos entreprises, vos demandes (réponses, historique, messages), vos
          questions juridiques, vos abonnements et paiements, ainsi que les pièces déposées et les documents livrés.
        </p>
        <a href="/api/account/export" className={buttonVariants({ variant: "outline" })}>
          <Download className="h-4 w-4" aria-hidden="true" /> Télécharger l&apos;archive
        </a>
      </Card>

      <Card className="mt-6 space-y-3 border-destructive/30 p-6">
        <h2 className="font-serif text-xl font-semibold">Supprimer mon compte</h2>
        <p className="text-sm text-muted-foreground">
          La suppression est définitive : vos réponses, pièces, documents livrés, messages, questions et entreprises sont
          effacés et votre identité anonymisée. Sont conservés, comme la loi l&apos;impose : les reçus de paiement (10 ans)
          et les dossiers soumis à une obligation légale de conservation. Détails dans notre{" "}
          <Link href="/confidentialite" className="underline underline-offset-2">
            politique de confidentialité
          </Link>
          .
        </p>
        {blocker ? (
          <p className="rounded-md bg-warning/10 p-3 text-sm text-warning">{blocker}</p>
        ) : (
          <AccountDeletionForm />
        )}
      </Card>
    </DashboardShell>
  )
}
