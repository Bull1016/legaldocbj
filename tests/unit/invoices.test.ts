import { describe, expect, it } from "vitest"

import { formatInvoiceNumber, invoiceYear, splitTax } from "@/lib/invoice-format"
import { buildInvoicePdf, formatInvoiceAmount, invoiceFileName, type InvoicePdfData } from "@/lib/invoice-pdf"

describe("formatInvoiceNumber", () => {
  it("préfixe, année et séquence sur 6 chiffres", () => {
    expect(formatInvoiceNumber(2026, 123)).toBe("LDB-2026-000123")
    expect(formatInvoiceNumber(2027, 1_234_567)).toBe("LDB-2027-1234567")
  })
})

describe("invoiceYear", () => {
  it("suit l'heure du Bénin (UTC+1), pas UTC", () => {
    expect(invoiceYear(new Date("2026-12-31T22:59:00Z"))).toBe(2026)
    expect(invoiceYear(new Date("2026-12-31T23:30:00Z"))).toBe(2027)
  })
})

describe("splitTax", () => {
  it("sans TVA, le hors-taxes est le total", () => {
    expect(splitTax(15000, 0)).toEqual({ subtotal: 15000, taxAmount: 0 })
  })

  it("extrait la TVA d'un montant TTC, arrondie au franc, sans écart", () => {
    expect(splitTax(11800, 18)).toEqual({ subtotal: 10000, taxAmount: 1800 })
    const { subtotal, taxAmount } = splitTax(15000, 18)
    expect(subtotal).toBe(12712)
    expect(subtotal + taxAmount).toBe(15000)
  })
})

describe("reçu PDF", () => {
  const data: InvoicePdfData = {
    number: "LDB-2026-000001",
    issuedAt: new Date("2026-12-09T10:00:00Z"),
    paidAt: new Date("2026-12-09T09:59:00Z"),
    issuer: { legalName: "LegalDoc BJ", rccm: "RB/COT/26 B 1", ifu: "3202600000000", address: "Cotonou", email: null, phone: null },
    customerName: "Awa Dossou 🙂",
    customerEmail: "awa@example.com",
    customerCompany: "Dossou & Fils SARL",
    customerIfu: null,
    customerAddress: "Porto-Novo",
    lines: [
      { kind: "service", label: "Honoraires – Création de SARL (demande LDB-X) ".repeat(4), quantity: 1, unitAmount: 15000, amount: 15000 },
    ],
    subtotal: 12712,
    taxRate: 18,
    taxAmount: 2288,
    total: 15000,
    currency: "XOF",
    paymentReference: "PAY-1",
    paymentMode: "mtn",
    mecefCode: null,
  }

  it("produit un PDF même avec des caractères hors police standard", async () => {
    const bytes = await buildInvoicePdf(data)
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-")
    expect(bytes.length).toBeGreaterThan(1000)
  })

  it("formate les montants et le nom du fichier", () => {
    expect(formatInvoiceAmount(0)).toMatch(/^0 FCFA$/)
    expect(formatInvoiceAmount(15000).replace(/\s/g, " ")).toBe("15 000 FCFA")
    expect(invoiceFileName("LDB-2026-000001")).toBe("Recu_LDB-2026-000001.pdf")
  })
})
