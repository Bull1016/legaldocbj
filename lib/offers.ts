import "server-only"

import { and, asc, eq, inArray } from "drizzle-orm"
import { db } from "@/lib/db"
import { documentFee, documentOffer, documentOption, request } from "@/lib/db/schema"
import { ActionError } from "@/lib/action-error"
import { getActivePlan } from "@/lib/entitlements"
import {
  applyPlanToCatalog,
  computePricing,
  defaultSelection,
  selectionFromSnapshot,
  type OfferDef,
  type PricingCatalog,
  type PricingResult,
  type PricingSelection,
} from "@/lib/pricing"

type Executor = Pick<typeof db, "select">
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Formules (avec leurs frais légaux) et options d'une démarche. Par défaut les seules
 * actives, telles que proposées au client ; `includeInactive` pour le back-office.
 */
export async function loadPricingCatalog(
  documentTypeId: number,
  { executor = db, includeInactive = false }: { executor?: Executor; includeInactive?: boolean } = {}
): Promise<PricingCatalog & { offerIds: Map<string, number>; active: { offers: Map<string, boolean>; options: Map<string, boolean> } }> {
  const [offers, options] = await Promise.all([
    executor
      .select()
      .from(documentOffer)
      .where(
        and(
          eq(documentOffer.documentTypeId, documentTypeId),
          eq(documentOffer.archived, false),
          includeInactive ? undefined : eq(documentOffer.active, true)
        )
      )
      .orderBy(asc(documentOffer.sortOrder), asc(documentOffer.id)),
    executor
      .select()
      .from(documentOption)
      .where(
        and(eq(documentOption.documentTypeId, documentTypeId), includeInactive ? undefined : eq(documentOption.active, true))
      )
      .orderBy(asc(documentOption.sortOrder), asc(documentOption.id)),
  ])
  const fees =
    offers.length === 0
      ? []
      : await executor
          .select()
          .from(documentFee)
          .where(inArray(documentFee.offerId, offers.map((o) => o.id)))
          .orderBy(asc(documentFee.sortOrder), asc(documentFee.id))

  return {
    offers: offers.map(
      (o): OfferDef => ({
        key: o.key,
        name: o.name,
        description: o.description,
        price: o.price,
        features: o.features,
        delayLabel: o.delayLabel,
        highlight: o.highlight,
        includedFromPlan: o.includedFromPlan,
        fees: fees.filter((f) => f.offerId === o.id).map((f) => ({ label: f.label, amount: f.amount, payee: f.payee })),
      })
    ),
    options: options.map((o) => ({
      key: o.key,
      name: o.name,
      description: o.description,
      price: o.price,
      offerKeys: o.offerKeys,
    })),
    offerIds: new Map(offers.map((o) => [o.key, o.id])),
    active: {
      offers: new Map(offers.map((o) => [o.key, o.active])),
      options: new Map(options.map((o) => [o.key, o.active])),
    },
  }
}

/**
 * Formules actives d'une démarche, sans les identifiants internes (pour les pages).
 * `userId` : catalogue vu par ce client, formules incluses dans son abonnement à 0 (lot G).
 */
export async function getPricingCatalog(documentTypeId: number, { userId }: { userId?: string | null } = {}): Promise<PricingCatalog> {
  const [{ offers, options }, plan] = await Promise.all([
    loadPricingCatalog(documentTypeId),
    userId ? getActivePlan(userId) : Promise.resolve(null),
  ])
  return applyPlanToCatalog({ offers, options }, plan)
}

/**
 * Recalcule et fige sur la demande le montant de la sélection, à partir du catalogue en
 * base (jamais d'un montant envoyé par le client). À appeler dans la transaction qui
 * verrouille la demande, tant qu'elle est un brouillon non payé.
 * `selection` absente : la sélection enregistrée, sinon la formule par défaut.
 * Formule incluse dans l'abonnement actif du propriétaire (lot G) : honoraires à 0,
 * réévalué à chaque recalcul (un abonnement échu entre-temps ne les offre plus).
 */
export async function applyRequestPricing(
  tx: Tx,
  req: Pick<typeof request.$inferSelect, "id" | "documentTypeId" | "pricing" | "userId">,
  selection: PricingSelection | null | undefined
): Promise<PricingResult> {
  // Lectures séquentielles : une transaction n'utilise qu'une connexion.
  const base = await loadPricingCatalog(req.documentTypeId, { executor: tx })
  const plan = await getActivePlan(req.userId, { executor: tx })
  const catalog = applyPlanToCatalog(base, plan)
  if (catalog.offers.length === 0) throw new ActionError("Cette démarche n'a aucune formule disponible pour le moment")
  const chosen = selection ?? selectionFromSnapshot(req.pricing) ?? defaultSelection(catalog)!
  const result = computePricing(catalog, chosen)
  if (!result.ok) throw new ActionError(result.error)
  const { pricing } = result

  await tx
    .update(request)
    .set({
      offerId: catalog.offerIds.get(pricing.snapshot.offer.key) ?? null,
      pricing: pricing.snapshot,
      servicesAmount: pricing.servicesAmount,
      optionsAmount: pricing.optionsAmount,
      feesAmount: pricing.feesAmount,
      totalAmount: pricing.totalAmount,
    })
    .where(eq(request.id, req.id))
  return pricing
}
