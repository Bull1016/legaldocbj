// Règles pures des reçus (sans base) : numérotation et calcul des taxes.

/** Fuseau du Bénin : l'année de numérotation suit l'heure locale, pas UTC. */
export const INVOICE_TIME_ZONE = "Africa/Porto-Novo"

export const INVOICE_NUMBER_PREFIX = "LDB"

export function invoiceYear(date: Date): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: INVOICE_TIME_ZONE, year: "numeric" }).format(date))
}

/** `LDB-2026-000123` : séquentiel par année, sur 6 chiffres au moins. */
export function formatInvoiceNumber(year: number, sequence: number): string {
  return `${INVOICE_NUMBER_PREFIX}-${year}-${String(sequence).padStart(6, "0")}`
}

/**
 * Le montant encaissé est TTC. Avec un taux > 0, on en extrait le hors-taxes
 * (arrondi au franc) et la taxe, de sorte que subtotal + taxAmount = total.
 */
export function splitTax(total: number, taxRate: number): { subtotal: number; taxAmount: number } {
  if (taxRate <= 0) return { subtotal: total, taxAmount: 0 }
  const subtotal = Math.round((total * 100) / (100 + taxRate))
  return { subtotal, taxAmount: total - subtotal }
}

/**
 * Comme `splitTax`, mais une part du total (frais légaux : débours reversés tels quels,
 * lot D) est hors du champ de la taxe : la taxe n'est extraite que du reste.
 */
export function splitTaxExcluding(total: number, nonTaxable: number, taxRate: number): { subtotal: number; taxAmount: number } {
  const taxable = Math.max(0, total - Math.min(Math.max(nonTaxable, 0), total))
  const { taxAmount } = splitTax(taxable, taxRate)
  return { subtotal: total - taxAmount, taxAmount }
}
