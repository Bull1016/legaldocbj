import "server-only"

import type { InvoiceIssuer } from "@/lib/db/schema"

// Coordonnées de LegalDoc BJ (émetteur des reçus), lues dans l'environnement.
// À ne pas confondre avec `lib/company.ts` (sociétés des clients).

function env(name: string): string | null {
  const value = process.env[name]?.trim()
  return value ? value : null
}

export function getIssuerInfo(): InvoiceIssuer {
  return {
    legalName: env("COMPANY_LEGAL_NAME") ?? "LegalDoc BJ",
    rccm: env("COMPANY_RCCM"),
    ifu: env("COMPANY_IFU"),
    address: env("COMPANY_ADDRESS"),
    email: env("COMPANY_EMAIL"),
    phone: env("COMPANY_PHONE"),
  }
}

/**
 * Taux de TVA appliqué aux reçus, en pourcentage entier (0 tant que l'assujettissement
 * n'est pas confirmé, décision D2). Les prix affichés sont TTC : la TVA est extraite du total.
 */
export function getInvoiceTaxRate(): number {
  const raw = env("INVOICE_VAT_RATE")
  if (!raw) return 0
  const rate = Number(raw)
  if (!Number.isInteger(rate) || rate < 0 || rate > 100) {
    throw new Error("INVOICE_VAT_RATE doit être un entier entre 0 et 100")
  }
  return rate
}
