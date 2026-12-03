import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { eq } from "drizzle-orm"
import { CheckCircle2, Clock, CreditCard, XCircle } from "lucide-react"
import { db } from "@/lib/db"
import { documentType, payment, request } from "@/lib/db/schema"
import { getSessionUser, requireUser } from "@/lib/session"
import { SiteHeader } from "@/components/site-header"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { isSimulatedPaymentAllowed, processPaymentSuccess, syncPaymentWithFedaPay } from "@/lib/fedapay"
import { formatPrice } from "@/lib/status"

export const dynamic = "force-dynamic"

// Page de retour FedaPay (callback_url) et guichet de simulation en local.
export default async function PaymentCheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>
  searchParams: Promise<{ simulated?: string }>
}) {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard")
  const { reference } = await params
  const { simulated } = await searchParams

  const isSimulatedAllowed = isSimulatedPaymentAllowed() && simulated === "true"

  let [payRecord] = await db.select().from(payment).where(eq(payment.reference, reference))
  if (!payRecord || payRecord.userId !== user.id) {
    notFound()
  }

  // Le webhook peut arriver après le retour du client : on interroge FedaPay.
  if (payRecord.status === "pending" && payRecord.transactionId) {
    await syncPaymentWithFedaPay(reference)
    ;[payRecord] = await db.select().from(payment).where(eq(payment.reference, reference))
  }

  let label = "Abonnement LegalDoc BJ"
  if (payRecord.requestId) {
    const [row] = await db
      .select({ name: documentType.name, reference: request.reference })
      .from(request)
      .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
      .where(eq(request.id, payRecord.requestId))
    if (row) label = `${row.name} (${row.reference})`
  }
  const destination = payRecord.requestId ? `/dashboard/demandes/${payRecord.requestId}` : "/dashboard/abonnement"

  async function handleSimulateSuccess() {
    "use server"
    const authUser = await requireUser()
    const [currentPay] = await db.select().from(payment).where(eq(payment.reference, reference))
    if (!currentPay || currentPay.userId !== authUser.id) {
      throw new Error("Non autorisé")
    }
    if (!isSimulatedPaymentAllowed()) {
      throw new Error("Paiement simulé interdit hors développement local")
    }
    await processPaymentSuccess({
      reference,
      transactionId: `SIM-${crypto.randomUUID()}`,
      mode: "MTN Mobile Money Sandbox",
    })
    redirect(currentPay.requestId ? `/dashboard/demandes/${currentPay.requestId}` : "/dashboard/abonnement")
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="container mx-auto max-w-xl flex-1 px-4 py-12">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl">
              <CreditCard className="h-5 w-5 text-primary" aria-hidden="true" /> Paiement
            </CardTitle>
            <CardDescription>
              Référence : <span className="font-mono">{reference}</span>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 p-4">
              <div>
                <p className="text-sm text-muted-foreground">Objet</p>
                <p className="font-semibold">{label}</p>
              </div>
              <p className="text-xl font-bold">{formatPrice(payRecord.amount)}</p>
            </div>

            {payRecord.status === "approved" ? (
              <div className="space-y-2 rounded-xl border border-success/30 bg-success/10 p-6 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-success" aria-hidden="true" />
                <h2 className="text-lg font-semibold">Paiement confirmé</h2>
                <p className="text-sm text-muted-foreground">Merci ! Un e-mail de confirmation vous a été envoyé.</p>
              </div>
            ) : payRecord.status === "pending" ? (
              <div className="space-y-2 rounded-xl border border-warning/30 bg-warning/10 p-6 text-center">
                <Clock className="mx-auto h-10 w-10 text-warning" aria-hidden="true" />
                <h2 className="text-lg font-semibold">Paiement en attente de confirmation</h2>
                <p className="text-sm text-muted-foreground">
                  Si vous venez de payer, la confirmation peut prendre quelques instants. Rechargez la page.
                </p>
                {payRecord.paymentUrl && !payRecord.paymentUrl.startsWith("/") && (
                  <a href={payRecord.paymentUrl} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Reprendre le paiement sur FedaPay
                  </a>
                )}
              </div>
            ) : (
              <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-center">
                <XCircle className="mx-auto h-10 w-10 text-destructive" aria-hidden="true" />
                <h2 className="text-lg font-semibold">Paiement non abouti</h2>
                <p className="text-sm text-muted-foreground">
                  Aucun montant n&apos;a été débité. Vous pouvez relancer le paiement depuis votre espace.
                </p>
              </div>
            )}

            {isSimulatedAllowed && payRecord.status === "pending" && (
              <form action={handleSimulateSuccess}>
                <Button type="submit" className="w-full">
                  Simuler le paiement de {formatPrice(payRecord.amount)} (développement)
                </Button>
              </form>
            )}
          </CardContent>
          <CardFooter className="justify-center">
            <Link href={destination} className={buttonVariants({ variant: "ghost" })}>
              {payRecord.requestId ? "Voir ma demande" : "Voir mon abonnement"}
            </Link>
          </CardFooter>
        </Card>
      </main>
    </div>
  )
}
