// PDF d'un reçu, généré à la demande côté serveur avec pdf-lib (rien n'est stocké).

import type { InvoiceIssuer, InvoiceLine } from "@/lib/db/schema"
import { INVOICE_TIME_ZONE } from "@/lib/invoice-format"
import { toEncodable, wrapLine } from "@/lib/template-documents"

export type InvoicePdfData = {
  number: string
  issuedAt: Date
  paidAt: Date
  issuer: InvoiceIssuer
  customerName: string
  customerEmail: string
  customerCompany: string | null
  customerIfu: string | null
  customerAddress: string | null
  lines: InvoiceLine[]
  subtotal: number
  taxRate: number
  taxAmount: number
  total: number
  currency: string
  paymentReference: string
  paymentMode: string | null
  mecefCode: string | null
}

/** Montant en francs CFA, sans « Gratuit » pour 0 (contrairement à `formatPrice`). */
export function formatInvoiceAmount(amount: number, currency = "XOF"): string {
  const value = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(amount)
  return `${value} ${currency === "XOF" ? "FCFA" : currency}`
}

export function formatInvoiceDate(date: Date): string {
  return date.toLocaleDateString("fr-FR", { timeZone: INVOICE_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric" })
}

export function invoiceFileName(number: string): string {
  return `Recu_${number.replace(/[^A-Za-z0-9-]/g, "_")}.pdf`
}

export async function buildInvoicePdf(data: InvoicePdfData): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib")
  const pdf = await PDFDocument.create()
  pdf.setTitle(`Reçu ${data.number}`)
  pdf.setCreator("LegalDoc BJ")
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const supported = new Set(font.getCharacterSet())
  const enc = (text: string) => toEncodable(text, supported)

  const [pageWidth, pageHeight] = [595.28, 841.89] // A4
  const margin = 50
  const right = pageWidth - margin
  const muted = rgb(0.38, 0.4, 0.45)
  const line = rgb(0.85, 0.86, 0.88)

  let page = pdf.addPage([pageWidth, pageHeight])
  let y = pageHeight - margin

  const text = (value: string, x: number, at: number, size = 10, f = font, color = rgb(0.1, 0.1, 0.12)) =>
    page.drawText(enc(value), { x, y: at, size, font: f, color })
  const textRight = (value: string, x: number, at: number, size = 10, f = font) =>
    text(value, x - f.widthOfTextAtSize(enc(value), size), at, size, f)
  const rule = (at: number) =>
    page.drawLine({ start: { x: margin, y: at }, end: { x: right, y: at }, thickness: 0.8, color: line })

  // En-tête : émetteur à gauche, titre et numéro à droite.
  text(data.issuer.legalName, margin, y - 16, 16, bold)
  textRight("REÇU", right, y - 16, 18, bold)
  let left = y - 34
  const issuerLines = [
    data.issuer.address,
    [data.issuer.rccm && `RCCM : ${data.issuer.rccm}`, data.issuer.ifu && `IFU : ${data.issuer.ifu}`].filter(Boolean).join(" · "),
    [data.issuer.email, data.issuer.phone].filter(Boolean).join(" · "),
  ].filter((l): l is string => Boolean(l))
  for (const l of issuerLines) {
    text(l, margin, left, 9, font, muted)
    left -= 13
  }
  textRight(`N° ${data.number}`, right, y - 36, 10, bold)
  textRight(`Émis le ${formatInvoiceDate(data.issuedAt)}`, right, y - 50, 9)
  y = Math.min(left, y - 50) - 20
  rule(y)
  y -= 22

  // Client.
  text("Client", margin, y, 9, bold, muted)
  y -= 15
  const customerLines = [
    data.customerCompany ? `${data.customerCompany} (${data.customerName})` : data.customerName,
    data.customerIfu ? `IFU : ${data.customerIfu}` : null,
    data.customerAddress,
    data.customerEmail,
  ].filter((l): l is string => Boolean(l))
  for (const l of customerLines) {
    text(l, margin, y, 10)
    y -= 14
  }
  y -= 16

  // Lignes.
  const colQty = right - 190
  const colUnit = right - 95
  page.drawRectangle({ x: margin, y: y - 6, width: right - margin, height: 20, color: rgb(0.95, 0.95, 0.96) })
  text("Désignation", margin + 6, y, 9, bold)
  textRight("Qté", colQty, y, 9, bold)
  textRight("Prix unitaire", colUnit, y, 9, bold)
  textRight("Montant", right - 6, y, 9, bold)
  y -= 24
  const labelWidth = colQty - 40 - (margin + 6)
  for (const item of data.lines) {
    const wrapped = wrapLine(enc(item.label), labelWidth, (t) => font.widthOfTextAtSize(t, 10))
    if (y - wrapped.length * 13 < margin + 120) {
      page = pdf.addPage([pageWidth, pageHeight])
      y = pageHeight - margin
    }
    textRight(String(item.quantity), colQty, y, 10)
    textRight(formatInvoiceAmount(item.unitAmount, data.currency), colUnit, y, 10)
    textRight(formatInvoiceAmount(item.amount, data.currency), right - 6, y, 10)
    for (const w of wrapped) {
      text(w, margin + 6, y, 10)
      y -= 13
    }
    y -= 6
    rule(y + 4)
    y -= 10
  }

  // Totaux.
  const totals: [string, string, boolean][] = []
  if (data.taxRate > 0) {
    totals.push(["Total HT", formatInvoiceAmount(data.subtotal, data.currency), false])
    totals.push([`TVA ${data.taxRate} %`, formatInvoiceAmount(data.taxAmount, data.currency), false])
    totals.push(["Total TTC payé", formatInvoiceAmount(data.total, data.currency), true])
  } else {
    totals.push(["Total payé", formatInvoiceAmount(data.total, data.currency), true])
  }
  for (const [label, value, strong] of totals) {
    textRight(label, colUnit, y, strong ? 11 : 10, strong ? bold : font)
    textRight(value, right - 6, y, strong ? 11 : 10, strong ? bold : font)
    y -= 17
  }
  y -= 14

  // Paiement.
  text("Paiement", margin, y, 9, bold, muted)
  y -= 15
  const paymentLine = `Payé le ${formatInvoiceDate(data.paidAt)}${data.paymentMode ? ` par ${data.paymentMode}` : ""} (FedaPay), référence ${data.paymentReference}.`
  for (const l of wrapLine(enc(paymentLine), right - margin, (t) => font.widthOfTextAtSize(t, 10))) {
    text(l, margin, y, 10)
    y -= 14
  }
  if (data.mecefCode) {
    text(`Code MECeF/DGI : ${data.mecefCode}`, margin, y, 10)
  }

  // Pied de page.
  const footer = data.mecefCode
    ? "Facture normalisée certifiée par le système e-MECeF de la DGI."
    : "Ce reçu atteste du paiement reçu. Il ne constitue pas une facture normalisée e-MECeF."
  for (const [i, l] of wrapLine(enc(footer), right - margin, (t) => font.widthOfTextAtSize(t, 8)).entries()) {
    text(l, margin, margin - 10 + 11 * (1 - i), 8, font, muted)
  }

  return pdf.save()
}
