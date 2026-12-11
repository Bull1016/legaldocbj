import { NextResponse } from "next/server"
import { markPaymentFailed, PaymentAmountMismatchError, processPaymentSuccess } from "@/lib/fedapay"
import { db } from "@/lib/db"
import { payment } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { verifyFedaPayWebhook } from "@/lib/fedapay-webhook"
import { alertOps } from "@/lib/alerts"
import { logger } from "@/lib/logger"

export async function POST(req: Request) {
  try {
    const rawBody = await req.text()
    const signature = req.headers.get("x-fedapay-signature")
    const webhookSecret = process.env.FEDAPAY_WEBHOOK_SECRET

    if (!signature || !webhookSecret) {
      return NextResponse.json({ error: "Signature manquante ou non configurée" }, { status: 401 })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- charge utile FedaPay non typée, champs lus défensivement
    let body: any
    try {
      body = verifyFedaPayWebhook(rawBody, signature, webhookSecret)
    } catch (sigErr) {
      // Pas d'alerte : n'importe qui peut appeler l'URL. Une rafale se verra dans les logs.
      logger.warn("Webhook FedaPay : signature invalide", { error: sigErr })
      return NextResponse.json({ error: "Signature invalide" }, { status: 401 })
    }

    // FedaPay webhook payload standard structure
    // FedaPay place le type dans `name` (ex. "transaction.approved") ; `event`/`type` par prudence.
    const eventType = body.name || body.event || body.type
    const transaction = body.entity || body.data?.transaction || body.transaction

    if (!transaction) {
      return NextResponse.json({ received: true })
    }

    const isApprovedEvent = eventType === "transaction.approved"
    const isApprovedCreatedEvent = eventType === "transaction.created" && transaction.status === "approved"

    if (isApprovedEvent || isApprovedCreatedEvent) {
      const reference = transaction.custom_metadata?.paymentReference || transaction.merchant_reference
      const transactionId = transaction.id ? String(transaction.id) : undefined
      const mode = transaction.mode || transaction.payment_method?.name
      const providerAmount = Number(transaction.amount)
      const providerCurrency = transaction.currency?.iso || "XOF"

      if (reference) {
        const [storedPayment] = await db.select().from(payment).where(eq(payment.reference, reference))
        if (!storedPayment) {
          logger.warn("Webhook FedaPay : paiement inconnu", { reference, transactionId })
          return NextResponse.json({ error: "Paiement introuvable" }, { status: 404 })
        }

        if (storedPayment.amount !== providerAmount || storedPayment.currency !== providerCurrency) {
          // Événement signé mais incohérent : à examiner (configuration ou fraude).
          await alertOps("fedapay-montant-incoherent", "Webhook FedaPay signé avec un montant ou une devise incohérents", {
            reference,
            transactionId,
            attendu: { amount: storedPayment.amount, currency: storedPayment.currency },
            recu: { amount: providerAmount, currency: providerCurrency },
          })
          return NextResponse.json({ error: "Incohérence du montant ou de la devise" }, { status: 400 })
        }

        try {
          await processPaymentSuccess({
            reference,
            transactionId,
            mode,
            amount: providerAmount,
          })
        } catch (error) {
          if (!(error instanceof PaymentAmountMismatchError)) throw error
          // Encaissé, mais pas le total figé de la demande (sélection modifiée depuis le
          // lien de paiement) : rien n'est validé, à régulariser à la main (remboursement).
          await alertOps("fedapay-total-demande-incoherent", "Paiement FedaPay différent du total figé de la demande", {
            reference,
            transactionId,
            paye: error.paidAmount,
            attendu: error.expectedAmount,
          })
          return NextResponse.json({ error: "Montant différent du total de la demande" }, { status: 400 })
        }
        logger.info("Paiement validé par webhook", { reference, transactionId, amount: providerAmount })
      }
    }

    const isFailedEvent =
      eventType === "transaction.declined" ||
      eventType === "transaction.canceled" ||
      (eventType === "transaction.updated" && (transaction.status === "declined" || transaction.status === "canceled"))
    if (isFailedEvent) {
      const reference = transaction.custom_metadata?.paymentReference || transaction.merchant_reference
      if (reference) {
        await markPaymentFailed(reference, transaction.status === "canceled" || eventType === "transaction.canceled" ? "canceled" : "declined")
      }
    }

    return NextResponse.json({ received: true })
  } catch (error) {
    // Erreur de traitement (base, code) : 500 pour que FedaPay renvoie l'événement.
    await alertOps("fedapay-webhook", "Échec du traitement d'un webhook FedaPay", { error })
    return NextResponse.json({ error: "Webhook error" }, { status: 500 })
  }
}
