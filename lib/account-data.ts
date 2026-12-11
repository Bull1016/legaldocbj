import "server-only"

import { get } from "@vercel/blob"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import { strToU8, zipSync, type Zippable } from "fflate"
import { db } from "@/lib/db"
import {
  company,
  documentField,
  documentType,
  emailPreference,
  invoice,
  legalAdvice,
  obligation,
  payment,
  request,
  requestDeliverable,
  requestEvent,
  requestMessage,
  requestValue,
  subscription,
  user,
} from "@/lib/db/schema"
import { logger } from "@/lib/logger"

// Export des données d'un compte (lot H, droit d'accès et de portabilité APDP) : un JSON
// lisible et les fichiers du client (pièces déposées, documents finaux non retirés), dans
// une archive ZIP. Jamais d'identifiant interne ni d'URL de blob dans le JSON.

/** Garde-fous : au-delà, les fichiers restants sont listés sans être joints. */
export const EXPORT_MAX_FILES = 200
export const EXPORT_MAX_BYTES = 150 * 1024 * 1024

type ExportFile = { path: string; url: string }

/** Données du compte, organisées par rubrique, et fichiers à joindre. */
export async function collectAccountData(userId: string) {
  const [profile] = await db
    .select({ name: user.name, email: user.email, emailVerified: user.emailVerified, role: user.role, createdAt: user.createdAt })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  if (!profile) throw new Error("Compte introuvable")

  const [companies, requests, advice, subscriptions, payments, invoices, [preferences]] = await Promise.all([
    db.select().from(company).where(eq(company.userId, userId)).orderBy(asc(company.createdAt)),
    db
      .select({ request, documentTypeName: documentType.name })
      .from(request)
      .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
      .where(eq(request.userId, userId))
      .orderBy(asc(request.createdAt)),
    db.select().from(legalAdvice).where(eq(legalAdvice.userId, userId)).orderBy(asc(legalAdvice.createdAt)),
    db.select().from(subscription).where(eq(subscription.userId, userId)).orderBy(asc(subscription.createdAt)),
    db.select().from(payment).where(eq(payment.userId, userId)).orderBy(asc(payment.createdAt)),
    db.select().from(invoice).where(eq(invoice.userId, userId)).orderBy(asc(invoice.issuedAt)),
    db
      .select({ draftRemindersOptOutAt: emailPreference.draftRemindersOptOutAt })
      .from(emailPreference)
      .where(eq(emailPreference.userId, userId))
      .limit(1),
  ])

  const requestIds = requests.map((r) => r.request.id)
  const companyIds = companies.map((c) => c.id)
  const [values, events, messages, deliverables, obligations] = await Promise.all([
    requestIds.length
      ? db
          .select({ value: requestValue, label: documentField.label })
          .from(requestValue)
          .leftJoin(documentField, eq(documentField.id, requestValue.fieldId))
          .where(inArray(requestValue.requestId, requestIds))
          .orderBy(asc(requestValue.id))
      : [],
    requestIds.length
      ? db.select().from(requestEvent).where(inArray(requestEvent.requestId, requestIds)).orderBy(asc(requestEvent.createdAt))
      : [],
    requestIds.length
      ? db.select().from(requestMessage).where(inArray(requestMessage.requestId, requestIds)).orderBy(asc(requestMessage.createdAt))
      : [],
    requestIds.length
      ? db
          .select()
          .from(requestDeliverable)
          .where(and(inArray(requestDeliverable.requestId, requestIds), isNull(requestDeliverable.archivedAt)))
          .orderBy(asc(requestDeliverable.createdAt))
      : [],
    companyIds.length
      ? db.select().from(obligation).where(inArray(obligation.companyId, companyIds)).orderBy(asc(obligation.dueDate))
      : [],
  ])

  const companyName = new Map(companies.map((c) => [c.id, c.name]))
  const requestRef = new Map(requests.map((r) => [r.request.id, r.request.reference]))
  const files: ExportFile[] = []
  const safe = (name: string) => name.replace(/[\\/:*?"<>|\r\n]/g, "_").slice(0, 120) || "fichier"

  const data = {
    exportedAt: new Date().toISOString(),
    profile,
    emailPreferences: { draftRemindersOptOutAt: preferences?.draftRemindersOptOutAt ?? null },
    companies: companies.map((c) => ({
      id: c.publicId,
      name: c.name,
      legalForm: c.legalForm,
      rccm: c.rccm,
      ifu: c.ifu,
      capital: c.capital,
      address: c.address,
      city: c.city,
      status: c.status,
      createdAt: c.createdAt,
      obligations: obligations
        .filter((o) => o.companyId === c.id)
        .map((o) => ({ title: o.title, description: o.description, dueDate: o.dueDate, category: o.category, status: o.status })),
    })),
    requests: requests.map(({ request: r, documentTypeName }) => ({
      id: r.publicId,
      reference: r.reference,
      service: documentTypeName,
      company: r.companyId ? (companyName.get(r.companyId) ?? null) : null,
      status: r.status,
      paymentStatus: r.paymentStatus,
      pricing: r.pricing,
      totalAmount: r.totalAmount,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      answers: values
        .filter((v) => v.value.requestId === r.id)
        .map(({ value: v, label }) => {
          let file: string | null = null
          if (v.fileUrl) {
            file = `fichiers/${r.reference}/pieces/${v.publicId.slice(0, 8)}_${safe(v.fileName ?? "piece")}`
            files.push({ path: file, url: v.fileUrl })
          }
          return { field: label ?? v.fieldKey, item: v.itemIndex, value: v.value, fileName: v.fileName, file }
        }),
      history: events.filter((e) => e.requestId === r.id).map((e) => ({ type: e.type, message: e.message, at: e.createdAt })),
      messages: messages
        .filter((m) => m.requestId === r.id)
        .map((m) => ({ from: m.authorRole === "client" ? "vous" : "LegalDoc BJ", body: m.body, at: m.createdAt })),
      deliverables: deliverables
        .filter((d) => d.requestId === r.id)
        .map((d) => {
          const file = `fichiers/${r.reference}/documents/${d.publicId.slice(0, 8)}_${safe(d.fileName)}`
          files.push({ path: file, url: d.fileUrl })
          return { label: d.label, fileName: d.fileName, deliveredAt: d.createdAt, file }
        }),
    })),
    legalAdvice: advice.map((a) => ({
      subject: a.subject,
      category: a.category,
      question: a.description,
      status: a.status,
      response: a.response,
      askedAt: a.createdAt,
      answeredAt: a.answeredAt,
    })),
    subscriptions: subscriptions.map((s) => ({
      plan: s.plan,
      status: s.status,
      price: s.price,
      startDate: s.startDate,
      endDate: s.endDate,
      canceledAt: s.canceledAt,
      company: companyName.get(s.companyId) ?? null,
    })),
    payments: payments.map((p) => ({
      reference: p.reference,
      amount: p.amount,
      currency: p.currency,
      status: p.status,
      mode: p.mode,
      request: p.requestId ? (requestRef.get(p.requestId) ?? null) : null,
      createdAt: p.createdAt,
    })),
    invoices: invoices.map((i) => ({
      number: i.number,
      issuedAt: i.issuedAt,
      total: i.total,
      currency: i.currency,
      lines: i.lines,
      downloadPath: `/api/invoices/${i.publicId}`,
    })),
  }
  return { data, files }
}

/** Archive ZIP de l'export : `donnees.json`, `LISEZMOI.txt` et les fichiers joints. */
export async function buildAccountExport(userId: string): Promise<{ zip: Uint8Array; fileCount: number; skipped: number }> {
  const { data, files } = await collectAccountData(userId)
  const entries: Zippable = {}
  const skipped: string[] = []
  let bytes = 0
  let fileCount = 0

  for (const file of files) {
    if (fileCount >= EXPORT_MAX_FILES || bytes >= EXPORT_MAX_BYTES) {
      skipped.push(file.path)
      continue
    }
    try {
      const blob = await get(file.url, { access: "private" })
      if (!blob || blob.statusCode !== 200 || !blob.stream) throw new Error("Fichier indisponible")
      const content = new Uint8Array(await new Response(blob.stream).arrayBuffer())
      bytes += content.byteLength
      entries[file.path] = [content, { level: 0 }]
      fileCount++
    } catch (error) {
      logger.warn("Fichier non joint à l'export du compte", { path: file.path, error })
      skipped.push(file.path)
    }
  }

  const readme = [
    "Export de vos données LegalDoc BJ",
    `Généré le ${new Date().toLocaleString("fr-FR", { timeZone: "Africa/Porto-Novo" })} (heure de Porto-Novo).`,
    "",
    "donnees.json : votre profil, vos entreprises, vos demandes (réponses, historique, messages, documents),",
    "vos questions juridiques, vos abonnements, paiements et reçus.",
    "fichiers/ : les pièces que vous avez déposées et les documents finaux livrés.",
    "Les reçus PDF se téléchargent depuis votre espace (chemin indiqué dans donnees.json).",
    ...(skipped.length > 0
      ? ["", "Fichiers non joints (indisponibles ou au-delà de la taille maximale de l'archive) :", ...skipped.map((p) => `- ${p}`)]
      : []),
    "",
  ].join("\n")

  entries["donnees.json"] = strToU8(JSON.stringify(data, null, 2))
  entries["LISEZMOI.txt"] = strToU8(readme)
  return { zip: zipSync(entries), fileCount, skipped: skipped.length }
}
