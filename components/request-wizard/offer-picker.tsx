"use client"

import { Check, Clock } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { compatibleOptionKeys, isOptionAvailable, offerTotal, type PricingCatalog, type PricingSelection } from "@/lib/pricing"
import { formatPrice } from "@/lib/status"

/** Choix de la formule et des options, premier écran de l'assistant (lot D). */
export function OfferPicker({
  catalog,
  selection,
  onChange,
  disabled,
}: {
  catalog: PricingCatalog
  selection: PricingSelection
  onChange: (selection: PricingSelection) => void
  disabled: boolean
}) {
  const options = catalog.options.filter((o) => isOptionAvailable(o, selection.offerKey))

  function chooseOffer(offerKey: string) {
    // Les options incompatibles avec la nouvelle formule sont retirées.
    onChange({ offerKey, optionKeys: compatibleOptionKeys(catalog, offerKey, selection.optionKeys) })
  }

  function toggleOption(key: string, checked: boolean) {
    const keys = checked ? [...selection.optionKeys, key] : selection.optionKeys.filter((k) => k !== key)
    onChange({ ...selection, optionKeys: catalog.options.filter((o) => keys.includes(o.key)).map((o) => o.key) })
  }

  return (
    <section className="flex flex-col gap-6" aria-labelledby="wizard-offer-title">
      <div>
        <h3 id="wizard-offer-title" className="font-serif text-xl font-semibold">
          Choisissez votre formule
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Prix tout compris : nos honoraires et les frais légaux, que nous reversons pour vous à l&apos;administration.
        </p>
      </div>

      <RadioGroup value={selection.offerKey} onValueChange={(v) => !disabled && chooseOffer(v)} className="grid gap-3 sm:grid-cols-2">
        {catalog.offers.map((offer) => {
          const id = `offer-${offer.key}`
          const checked = selection.offerKey === offer.key
          const fees = offerTotal(offer) - offer.price
          return (
            <label
              key={offer.key}
              htmlFor={id}
              className={`relative flex cursor-pointer flex-col gap-3 rounded-lg border p-4 transition-colors ${
                checked ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40"
              }`}
            >
              {offer.highlight && (
                <span className="absolute -top-2.5 right-3 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                  Recommandée
                </span>
              )}
              <div className="flex items-start gap-3">
                <RadioGroupItem value={offer.key} id={id} className="mt-1" />
                <div className="flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold">{offer.name}</span>
                    <span className="tabular-nums text-lg font-semibold">{formatPrice(offerTotal(offer))}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {formatPrice(offer.price)} d&apos;honoraires{fees > 0 ? ` + ${formatPrice(fees)} de frais légaux` : ""}
                  </p>
                  {offer.includedBy && (
                    <p className="mt-1 inline-flex rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success">
                      Honoraires inclus dans votre abonnement {offer.includedBy.planName} (au lieu de{" "}
                      {formatPrice(offer.includedBy.listPrice)})
                    </p>
                  )}
                  {offer.description && <p className="mt-2 text-sm text-muted-foreground">{offer.description}</p>}
                </div>
              </div>
              {offer.features.length > 0 && (
                <ul className="flex flex-col gap-1 pl-7 text-sm">
                  {offer.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                      {f}
                    </li>
                  ))}
                </ul>
              )}
              {offer.delayLabel && (
                <p className="flex items-center gap-1.5 pl-7 text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {offer.delayLabel}
                </p>
              )}
            </label>
          )
        })}
      </RadioGroup>

      {options.length > 0 && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-base font-semibold">Options</legend>
          {options.map((option) => (
            <label key={option.key} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-muted/40">
              <Checkbox
                className="mt-0.5"
                checked={selection.optionKeys.includes(option.key)}
                onCheckedChange={(checked) => toggleOption(option.key, Boolean(checked))}
                disabled={disabled}
              />
              <span className="flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{option.name}</span>
                  <span className="tabular-nums text-sm font-semibold">+ {formatPrice(option.price)}</span>
                </span>
                {option.description && <span className="block text-sm text-muted-foreground">{option.description}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </section>
  )
}
