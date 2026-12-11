import type { PricingSnapshot } from "@/lib/pricing"
import { formatPrice } from "@/lib/status"

/**
 * Détail d'un montant (lot D) : honoraires de la formule, options, frais légaux, total.
 * Sert au récapitulatif de l'assistant et aux pages de détail (client et back-office).
 */
export function PricingBreakdown({
  snapshot,
  total,
  className = "",
}: {
  snapshot: PricingSnapshot
  total: number
  className?: string
}) {
  return (
    <dl className={`flex flex-col gap-1.5 text-sm ${className}`}>
      <Line
        label={`Honoraires – formule ${snapshot.offer.name}`}
        hint={
          snapshot.offer.includedBy
            ? `inclus dans l'abonnement ${snapshot.offer.includedBy.planName} (au lieu de ${formatPrice(snapshot.offer.includedBy.listPrice)})`
            : undefined
        }
        amount={snapshot.offer.price}
      />
      {snapshot.options.map((o) => (
        <Line key={o.key} label={`Option – ${o.name}`} amount={o.price} />
      ))}
      {snapshot.fees.map((f, i) => (
        <Line
          key={`${f.label}-${i}`}
          label={`Frais légaux – ${f.label}`}
          hint={f.payee ? `reversés à ${f.payee}` : "reversés à l'organisme"}
          amount={f.amount}
        />
      ))}
      <div className="mt-1 flex items-baseline justify-between gap-4 border-t pt-2 font-semibold">
        <dt>Total à payer</dt>
        <dd className="tabular-nums">{formatPrice(total)}</dd>
      </div>
    </dl>
  )
}

function Line({ label, hint, amount }: { label: string; hint?: string; amount: number }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">
        {label}
        {hint && <span className="block text-xs">{hint}</span>}
      </dt>
      <dd className="tabular-nums whitespace-nowrap">{formatPrice(amount)}</dd>
    </div>
  )
}
