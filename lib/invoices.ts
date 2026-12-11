import "server-only"

import { and, asc, eq, isNull, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  company,
  documentType,
  invoice,
  invoiceCounter,
  payment,
  request,
  subscription,
  user,
  type InvoiceLine,
} from "@/lib/db/schema"
import { getInvoiceTaxRate, getIssuerInfo } from "@/lib/company-info"
import { formatInvoiceNumber, invoiceYear, splitTaxExcluding } from "@/lib/invoice-format"
import { getPlan, SUBSCRIPTION_PERIOD_DAYS } from "@/lib/plans"
import type { PricingSnapshot } from "@/lib/pricing"

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Lignes du reçu d'une demande : honoraires de la formule, options, frais légaux (lot D). */
export function requestInvoiceLines(documentName: string, reference: string, pricing: PricingSnapshot): InvoiceLine[] {
  const line = (kind: InvoiceLine["kind"], label: string, amount: number): InvoiceLine => ({
    kind,
    label,
    quantity: 1,
    unitAmount: amount,
    amount,
  })
  return [
    line(
      "service",
      `Honoraires – ${documentName}, formule ${pricing.offer.name} (demande ${reference})${
        pricing.offer.includedBy ? `, inclus dans l'abonnement ${pricing.offer.includedBy.planName}` : ""
      }`,
      pricing.offer.price
    ),
    ...pricing.options.map((o) => line("option", `Option – ${o.name}`, o.price)),
    ...pricing.fees.map((f) => line("legal_fee", `Frais légaux – ${f.label}${f.payee ? ` (${f.payee})` : ""}`, f.amount)),
  ].filter((l) => l.kind === "service" || l.amount > 0)
}
type PaymentRow = typeof payment.$inferSelect

/** Prochain numéro de l'année : la ligne du compteur reste verrouillée jusqu'au commit. */
async function nextInvoiceNumber(tx: Transaction, year: number): Promise<string> {
  const [row] = await tx
    .insert(invoiceCounter)
    .values({ year, last: 1 })
    .onConflictDoUpdate({ target: invoiceCounter.year, set: { last: sql`${invoiceCounter.last} + 1` } })
    .returning({ last: invoiceCounter.last })
  return formatInvoiceNumber(year, row.last)
}

/**
 * Émet le reçu d'un paiement approuvé, dans la transaction de l'appelant.
 * Idempotent : si le paiement a déjà son reçu, il est renvoyé tel quel.
 */
export async function issueInvoiceForPayment(tx: Transaction, paid: PaymentRow, issuedAt = new Date()) {
  const [existing] = await tx.select().from(invoice).where(eq(invoice.paymentId, paid.id)).limit(1)
  if (existing) return existing

  const [customer] = await tx
    .select({ name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, paid.userId))
    .limit(1)
  if (!customer) throw new Error("Client du paiement introuvable")

  let lines: InvoiceLine[] = []
  let companyId: number | null = null
  // Frais légaux (débours reversés) : hors du champ de la TVA.
  let nonTaxable = 0

  if (paid.requestId) {
    const [req] = await tx
      .select({ reference: request.reference, companyId: request.companyId, pricing: request.pricing, name: documentType.name })
      .from(request)
      .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
      .where(eq(request.id, paid.requestId))
      .limit(1)
    if (req) {
      companyId = req.companyId
      const detailed = req.pricing ? requestInvoiceLines(req.name, req.reference, req.pricing) : []
      // Détail honoraires / options / frais légaux (lot D) s'il correspond au montant payé ;
      // sinon (paiement antérieur aux formules) une seule ligne.
      if (detailed.length > 0 && detailed.reduce((sum, l) => sum + l.amount, 0) === paid.amount) {
        lines = detailed
        nonTaxable = detailed.filter((l) => l.kind === "legal_fee").reduce((sum, l) => sum + l.amount, 0)
      } else {
        lines.push({
          kind: "service",
          label: `Honoraires – ${req.name} (demande ${req.reference})`,
          quantity: 1,
          unitAmount: paid.amount,
          amount: paid.amount,
        })
      }
    }
  } else if (paid.subscriptionId) {
    const [sub] = await tx
      .select({ plan: subscription.plan, companyId: subscription.companyId })
      .from(subscription)
      .where(eq(subscription.id, paid.subscriptionId))
      .limit(1)
    if (sub) {
      companyId = sub.companyId
      lines.push({
        kind: "subscription",
        label: `Abonnement ${getPlan(sub.plan)?.name ?? sub.plan} – ${SUBSCRIPTION_PERIOD_DAYS} jours`,
        quantity: 1,
        unitAmount: paid.amount,
        amount: paid.amount,
      })
    }
  }
  if (lines.length === 0) {
    lines.push({ kind: "service", label: `Paiement ${paid.reference}`, quantity: 1, unitAmount: paid.amount, amount: paid.amount })
  }

  const [customerCompany] = companyId
    ? await tx
        .select({ name: company.name, ifu: company.ifu, address: company.address, city: company.city })
        .from(company)
        .where(eq(company.id, companyId))
        .limit(1)
    : []

  const taxRate = getInvoiceTaxRate()
  const { subtotal, taxAmount } = splitTaxExcluding(paid.amount, nonTaxable, taxRate)
  const number = await nextInvoiceNumber(tx, invoiceYear(issuedAt))

  const [created] = await tx
    .insert(invoice)
    .values({
      number,
      paymentId: paid.id,
      userId: paid.userId,
      requestId: paid.requestId,
      subscriptionId: paid.subscriptionId,
      customerName: customer.name,
      customerEmail: customer.email,
      customerCompany: customerCompany?.name ?? null,
      customerIfu: customerCompany?.ifu ?? null,
      customerAddress:
        [customerCompany?.address, customerCompany?.city].filter(Boolean).join(", ") || null,
      issuer: getIssuerInfo(),
      lines,
      currency: paid.currency,
      subtotal,
      taxRate,
      taxAmount,
      total: paid.amount,
      paymentReference: paid.reference,
      paymentMode: paid.mode,
      paidAt: paid.updatedAt,
      issuedAt,
    })
    .returning()
  return created
}

/**
 * Rattrapage (tâche quotidienne) : émet le reçu des paiements approuvés qui n'en ont pas,
 * par exemple ceux validés avant la mise en service des reçus. Une transaction par paiement.
 */
export async function issueMissingInvoices(limit = 200): Promise<number> {
  const missing = await db
    .select({ id: payment.id })
    .from(payment)
    .leftJoin(invoice, eq(invoice.paymentId, payment.id))
    .where(and(eq(payment.status, "approved"), isNull(invoice.id)))
    .orderBy(asc(payment.updatedAt), asc(payment.id))
    .limit(limit)

  let issued = 0
  for (const { id } of missing) {
    const created = await db.transaction(async (tx) => {
      const [paid] = await tx.select().from(payment).where(eq(payment.id, id)).for("update")
      if (!paid || paid.status !== "approved") return false
      const [existing] = await tx.select({ id: invoice.id }).from(invoice).where(eq(invoice.paymentId, id)).limit(1)
      if (existing) return false
      await issueInvoiceForPayment(tx, paid)
      return true
    })
    if (created) issued++
  }
  return issued
}
