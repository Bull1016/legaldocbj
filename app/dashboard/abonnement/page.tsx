import Link from "next/link"
import { redirect } from "next/navigation"
import { CreditCard, Download, Receipt } from "lucide-react"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { SubscriptionActions } from "@/components/subscription-actions"
import { getMyInvoices, getMySubscription } from "@/lib/queries"
import { getSessionUser } from "@/lib/session"
import { getPlan } from "@/lib/plans"
import { getConsultationQuota, getEntitlements } from "@/lib/entitlements"
import { formatPrice } from "@/lib/status"

const PAYMENT_LABELS: Record<string, string> = {
  pending: "En attente",
  approved: "Payé",
  declined: "Refusé",
  canceled: "Annulé",
}

function daysUntil(date: Date) {
  return Math.ceil((date.getTime() - new Date().getTime()) / 86_400_000)
}

export default async function MySubscriptionPage() {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard/abonnement")
  const [{ current, payments }, invoices, rights] = await Promise.all([
    getMySubscription(),
    getMyInvoices(),
    getEntitlements(user.id),
  ])
  const quota = rights.subscription ? await getConsultationQuota(user.id, { entitlements: rights }) : null
  const plan = current ? getPlan(current.plan) : undefined
  const daysLeft = current?.endDate ? daysUntil(current.endDate) : null

  return (
    <DashboardShell user={user} nav={clientNav} title="Mon abonnement">
      {!current ? (
        <Card className="flex flex-col items-center gap-3 p-12 text-center">
          <CreditCard className="h-10 w-10 text-muted-foreground/50" aria-hidden="true" />
          <p className="text-muted-foreground">Vous n&apos;avez pas d&apos;abonnement en cours.</p>
          <Link href="/abonnements" className={buttonVariants()}>
            Découvrir les offres
          </Link>
        </Card>
      ) : (
        <Card className="space-y-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl font-semibold">{plan?.name ?? current.plan}</h2>
              <p className="text-sm text-muted-foreground">{formatPrice(current.price)} / 30 jours</p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                current.status === "active" ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
              }`}
            >
              {current.status === "active" ? (current.canceledAt ? "Résilié à l'échéance" : "Actif") : "En attente de paiement"}
            </span>
          </div>

          {current.status === "active" && current.endDate && (
            <p className="text-sm">
              {current.canceledAt ? "Prend fin" : "Échéance"} le{" "}
              <strong>{current.endDate.toLocaleDateString("fr-FR")}</strong>
              {daysLeft !== null && daysLeft >= 0 && ` (dans ${daysLeft} jour${daysLeft > 1 ? "s" : ""})`}. Le
              renouvellement se fait manuellement : un rappel vous est envoyé par e-mail quelques jours avant.
            </p>
          )}

          {quota && rights.subscription?.id === current.id && (
            <div className="rounded-lg border bg-muted/30 p-4 text-sm">
              <p className="font-medium">Vos droits en cours</p>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                <li>
                  Consultations juridiques :{" "}
                  {quota.limit === null ? (
                    <strong className="text-foreground">illimitées</strong>
                  ) : (
                    <>
                      <strong className="text-foreground">
                        {quota.remaining} sur {quota.limit}
                      </strong>{" "}
                      restante{quota.limit > 1 ? "s" : ""} jusqu&apos;au{" "}
                      {quota.period?.end.toLocaleDateString("fr-FR", { timeZone: "Africa/Porto-Novo" })}
                    </>
                  )}
                </li>
                <li>Bibliothèque complète des modèles d&apos;actes</li>
                <li>Honoraires offerts sur les formalités marquées « Incluse » (frais légaux en sus)</li>
                {rights.priority && <li>Traitement prioritaire de vos demandes et consultations</li>}
              </ul>
            </div>
          )}

          {plan?.price ? (
            <SubscriptionActions
              subscriptionId={current.publicId}
              planId={current.plan}
              status={current.status}
              canceled={Boolean(current.canceledAt)}
            />
          ) : null}
          <Link href="/abonnements" className="inline-block text-sm text-primary underline underline-offset-2">
            Changer d&apos;offre
          </Link>
        </Card>
      )}

      {payments.length > 0 && (
        <>
          <h3 className="mb-3 mt-8 font-serif text-lg font-semibold">Historique des paiements</h3>
          <Card className="divide-y divide-border p-0">
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                <span className="text-muted-foreground">{p.createdAt.toLocaleDateString("fr-FR")}</span>
                <span className="font-medium">{formatPrice(p.amount)}</span>
                <span className="text-muted-foreground">{PAYMENT_LABELS[p.status] ?? p.status}</span>
              </div>
            ))}
          </Card>
        </>
      )}

      <h3 className="mb-3 mt-8 font-serif text-lg font-semibold">Mes reçus</h3>
      {invoices.length === 0 ? (
        <Card className="p-5 text-sm text-muted-foreground">
          Aucun reçu pour l&apos;instant. Un reçu est émis automatiquement pour chaque paiement validé (démarches et
          abonnements).
        </Card>
      ) : (
        <Card className="divide-y divide-border p-0">
          {invoices.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
              <Receipt className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {inv.requestPublicId ? (
                    <Link href={`/dashboard/demandes/${inv.requestPublicId}`} className="hover:underline">
                      {inv.label}
                    </Link>
                  ) : (
                    inv.label
                  )}
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {inv.number} · {inv.issuedAt.toLocaleDateString("fr-FR")}
                </p>
              </div>
              <span className="font-medium">{formatPrice(inv.total)}</span>
              <a
                href={`/api/invoices/${inv.id}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                PDF
                <span className="sr-only"> du reçu {inv.number}</span>
              </a>
            </div>
          ))}
        </Card>
      )}
    </DashboardShell>
  )
}
