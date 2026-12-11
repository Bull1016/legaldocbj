"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Save, Star, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { adminSaveOffers } from "@/app/actions/offers"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { offersPayloadSchema } from "@/lib/offer-rules"
import { pricingKeyFromLabel, type OfferDef, type OptionDef } from "@/lib/pricing"
import { PLANS } from "@/lib/plans"
import { formatPrice } from "@/lib/status"
import { useHydrated } from "@/lib/use-hydrated"

type EFee = { uid: string; label: string; amount: string; payee: string }
type EOffer = {
  uid: string
  key: string
  keyTouched: boolean
  name: string
  description: string
  price: string
  features: string
  delayLabel: string
  highlight: boolean
  active: boolean
  /** Offre d'abonnement à partir de laquelle les honoraires sont offerts ; "" = jamais (lot G). */
  includedFromPlan: string
  fees: EFee[]
}
type EOption = {
  uid: string
  key: string
  keyTouched: boolean
  name: string
  description: string
  price: string
  offerKeys: string[]
  active: boolean
}

export type EditableOffer = OfferDef & { active: boolean }
export type EditableOption = OptionDef & { active: boolean }

const NOT_INCLUDED = "none"
/** Choix « incluse à partir de » : une offre inclut les formalités des offres inférieures. */
const INCLUDED_ITEMS: Record<string, string> = {
  [NOT_INCLUDED]: "Jamais incluse",
  ...Object.fromEntries(PLANS.map((p) => [p.id, `À partir du ${p.name}`])),
}

// Identifiants des éléments ajoutés pendant l'édition (côté client seulement) ; ceux du rendu
// initial sont déterministes, sinon le HTML du serveur et du client diffèrent.
const uid = () => crypto.randomUUID()
const toInt = (value: string) => (value.trim() === "" ? Number.NaN : Number(value))

function toEditorOffers(offers: EditableOffer[]): EOffer[] {
  return offers.map((o, i) => ({
    uid: `offre-${i}`,
    key: o.key,
    keyTouched: true,
    name: o.name,
    description: o.description ?? "",
    price: String(o.price),
    features: o.features.join("\n"),
    delayLabel: o.delayLabel ?? "",
    highlight: o.highlight,
    active: o.active,
    includedFromPlan: o.includedFromPlan ?? "",
    fees: o.fees.map((f, j) => ({ uid: `frais-${i}-${j}`, label: f.label, amount: String(f.amount), payee: f.payee ?? "" })),
  }))
}

function toEditorOptions(options: EditableOption[]): EOption[] {
  return options.map((o, i) => ({
    uid: `option-${i}`,
    key: o.key,
    keyTouched: true,
    name: o.name,
    description: o.description ?? "",
    price: String(o.price),
    offerKeys: o.offerKeys,
    active: o.active,
  }))
}

function serialize(offers: EOffer[], options: EOption[]) {
  return {
    offers: offers.map((o) => ({
      key: o.key,
      name: o.name,
      description: o.description,
      price: toInt(o.price),
      features: o.features
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
      delayLabel: o.delayLabel,
      highlight: o.highlight,
      active: o.active,
      includedFromPlan: o.includedFromPlan || null,
      fees: o.fees.map((f) => ({ label: f.label, amount: toInt(f.amount), payee: f.payee })),
    })),
    options: options.map((o) => ({
      key: o.key,
      name: o.name,
      description: o.description,
      price: toInt(o.price),
      // Une formule retirée de la liste n'est plus visée.
      offerKeys: o.offerKeys.filter((k) => offers.some((offer) => offer.key === k)),
      active: o.active,
    })),
  }
}

/** Éditeur des formules (honoraires, frais légaux, contenu) et des options d'une démarche (lot D). */
export function OffersEditor({
  documentTypeId,
  documentTypeName,
  initialOffers,
  initialOptions,
}: {
  documentTypeId: string
  documentTypeName: string
  initialOffers: EditableOffer[]
  initialOptions: EditableOption[]
}) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [offers, setOffers] = useState<EOffer[]>(() => toEditorOffers(initialOffers))
  const [options, setOptions] = useState<EOption[]>(() => toEditorOptions(initialOptions))
  const [saving, setSaving] = useState(false)

  const payload = useMemo(() => serialize(offers, options), [offers, options])
  const check = useMemo(() => offersPayloadSchema.safeParse(payload), [payload])

  function updateOffer(id: string, patch: Partial<EOffer>) {
    setOffers((prev) =>
      prev.map((o) => {
        if (o.uid !== id) return o
        const next = { ...o, ...patch }
        if (patch.name !== undefined && !o.keyTouched) next.key = pricingKeyFromLabel(patch.name)
        return next
      })
    )
  }

  function setHighlight(id: string) {
    setOffers((prev) => prev.map((o) => ({ ...o, highlight: o.uid === id ? !o.highlight : false })))
  }

  function moveOffer(index: number, delta: number) {
    setOffers((prev) => {
      const target = index + delta
      if (target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      const [moved] = copy.splice(index, 1)
      copy.splice(target, 0, moved)
      return copy
    })
  }

  function updateFee(offerId: string, feeId: string, patch: Partial<EFee>) {
    setOffers((prev) =>
      prev.map((o) => (o.uid === offerId ? { ...o, fees: o.fees.map((f) => (f.uid === feeId ? { ...f, ...patch } : f)) } : o))
    )
  }

  function updateOption(id: string, patch: Partial<EOption>) {
    setOptions((prev) =>
      prev.map((o) => {
        if (o.uid !== id) return o
        const next = { ...o, ...patch }
        if (patch.name !== undefined && !o.keyTouched) next.key = pricingKeyFromLabel(patch.name)
        return next
      })
    )
  }

  async function handleSave() {
    if (!check.success) {
      toast.error(check.error.issues[0]?.message ?? "Formules invalides")
      return
    }
    setSaving(true)
    const result = await adminSaveOffers(documentTypeId, check.data)
    setSaving(false)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    toast.success("Formules et tarifs enregistrés")
    router.refresh()
  }

  const disabled = saving || !hydrated

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/admin/demarches"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour aux démarches
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-3xl font-bold tracking-tight">Formules et tarifs</h2>
            <p className="text-muted-foreground">
              Démarche : <span className="font-semibold text-foreground">{documentTypeName}</span>. Honoraires, frais
              légaux (encaissés puis reversés) et options payantes. Les demandes déjà créées gardent leur montant.
            </p>
          </div>
          <Button type="button" onClick={handleSave} disabled={disabled} className="gap-1.5">
            <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
        {!check.success && (
          <p className="text-sm text-warning" role="status">
            À corriger avant d&apos;enregistrer : {check.error.issues[0]?.message}
          </p>
        )}
      </div>

      <section className="space-y-4" aria-labelledby="offres-titre">
        <h3 id="offres-titre" className="font-serif text-xl font-semibold">
          Formules
        </h3>
        {offers.map((offer, index) => {
          const amount = (v: string) => (Number.isFinite(toInt(v)) ? toInt(v) : 0)
          const total = amount(offer.price) + offer.fees.reduce((sum, f) => sum + amount(f.amount), 0)
          const prefix = `offer-${offer.uid}`
          return (
            <Card key={offer.uid} className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{offer.name || "Nouvelle formule"}</span>
                  <span className="text-sm text-muted-foreground">· {formatPrice(total)} frais légaux compris</span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant={offer.highlight ? "secondary" : "ghost"}
                    size="sm"
                    className="gap-1.5"
                    aria-pressed={offer.highlight}
                    onClick={() => setHighlight(offer.uid)}
                  >
                    <Star className="h-4 w-4" aria-hidden="true" /> Mise en avant
                  </Button>
                  <Button type="button" variant="ghost" size="icon" onClick={() => moveOffer(index, -1)} disabled={index === 0}>
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Monter la formule {offer.name}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => moveOffer(index, 1)}
                    disabled={index === offers.length - 1}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Descendre la formule {offer.name}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setOffers((prev) => prev.filter((o) => o.uid !== offer.uid))}
                    disabled={offers.length === 1}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">Retirer la formule {offer.name}</span>
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${prefix}-name`}>Nom</Label>
                  <Input id={`${prefix}-name`} value={offer.name} onChange={(e) => updateOffer(offer.uid, { name: e.target.value })} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${prefix}-key`}>Clé technique</Label>
                  <Input
                    id={`${prefix}-key`}
                    value={offer.key}
                    className="font-mono"
                    onChange={(e) => updateOffer(offer.uid, { key: e.target.value, keyTouched: true })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${prefix}-price`}>Honoraires (FCFA)</Label>
                  <Input
                    id={`${prefix}-price`}
                    type="number"
                    min={0}
                    step={1}
                    value={offer.price}
                    onChange={(e) => updateOffer(offer.uid, { price: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${prefix}-delay`}>Délai annoncé</Label>
                  <Input
                    id={`${prefix}-delay`}
                    placeholder="Ex : 5 jours ouvrés"
                    value={offer.delayLabel}
                    onChange={(e) => updateOffer(offer.uid, { delayLabel: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${prefix}-included`}>Incluse dans les abonnements</Label>
                  <Select
                    items={INCLUDED_ITEMS}
                    value={offer.includedFromPlan || NOT_INCLUDED}
                    onValueChange={(v) => updateOffer(offer.uid, { includedFromPlan: !v || v === NOT_INCLUDED ? "" : v })}
                  >
                    <SelectTrigger id={`${prefix}-included`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(INCLUDED_ITEMS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Honoraires offerts aux abonnés ; frais légaux et options restent dus.</p>
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-3">
                  <Label htmlFor={`${prefix}-desc`}>Description courte</Label>
                  <Input
                    id={`${prefix}-desc`}
                    value={offer.description}
                    onChange={(e) => updateOffer(offer.uid, { description: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${prefix}-features`}>Ce qui est inclus (une ligne par point)</Label>
                <Textarea
                  id={`${prefix}-features`}
                  rows={3}
                  value={offer.features}
                  onChange={(e) => updateOffer(offer.uid, { features: e.target.value })}
                />
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Frais légaux (forfait, reversés à l&apos;organisme)</legend>
                {offer.fees.length === 0 && <p className="text-xs text-muted-foreground">Aucun frais légal pour cette formule.</p>}
                {offer.fees.map((fee, feeIndex) => (
                  <div key={fee.uid} className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_1.5fr_auto]">
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`${prefix}-fee-${fee.uid}-label`} className="text-xs">
                        Libellé
                      </Label>
                      <Input
                        id={`${prefix}-fee-${fee.uid}-label`}
                        placeholder="Ex : Immatriculation au RCCM"
                        value={fee.label}
                        onChange={(e) => updateFee(offer.uid, fee.uid, { label: e.target.value })}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`${prefix}-fee-${fee.uid}-amount`} className="text-xs">
                        Montant (FCFA)
                      </Label>
                      <Input
                        id={`${prefix}-fee-${fee.uid}-amount`}
                        type="number"
                        min={0}
                        step={1}
                        value={fee.amount}
                        onChange={(e) => updateFee(offer.uid, fee.uid, { amount: e.target.value })}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={`${prefix}-fee-${fee.uid}-payee`} className="text-xs">
                        Bénéficiaire
                      </Label>
                      <Input
                        id={`${prefix}-fee-${fee.uid}-payee`}
                        placeholder="Ex : APIEx, greffe, notaire"
                        value={fee.payee}
                        onChange={(e) => updateFee(offer.uid, fee.uid, { payee: e.target.value })}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => updateOffer(offer.uid, { fees: offer.fees.filter((f) => f.uid !== fee.uid) })}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">Retirer le frais {feeIndex + 1}</span>
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => updateOffer(offer.uid, { fees: [...offer.fees, { uid: uid(), label: "", amount: "0", payee: "" }] })}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter un frais légal
                </Button>
              </fieldset>

              <div className="flex items-center gap-3">
                <Switch
                  id={`${prefix}-active`}
                  checked={offer.active}
                  onCheckedChange={(active) => updateOffer(offer.uid, { active })}
                />
                <Label htmlFor={`${prefix}-active`}>Proposée aux clients</Label>
              </div>
            </Card>
          )
        })}
        <Button
          type="button"
          variant="outline"
          className="gap-1.5"
          onClick={() =>
            setOffers((prev) => [
              ...prev,
              {
                uid: uid(),
                key: `formule_${prev.length + 1}`,
                keyTouched: false,
                name: "",
                description: "",
                price: "0",
                features: "",
                delayLabel: "",
                highlight: false,
                active: true,
                includedFromPlan: "",
                fees: [],
              },
            ])
          }
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter une formule
        </Button>
      </section>

      <section className="space-y-4" aria-labelledby="options-titre">
        <div>
          <h3 id="options-titre" className="font-serif text-xl font-semibold">
            Options
          </h3>
          <p className="text-sm text-muted-foreground">
            Services payants ajoutés à la formule (traitement express, domiciliation, annonce légale…). Sans formule
            cochée, l&apos;option est proposée avec toutes.
          </p>
        </div>
        {options.map((option) => {
          const prefix = `option-${option.uid}`
          return (
            <Card key={option.uid} className="space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-[2fr_1.5fr_1fr_auto]">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${prefix}-name`}>Nom</Label>
                  <Input id={`${prefix}-name`} value={option.name} onChange={(e) => updateOption(option.uid, { name: e.target.value })} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${prefix}-key`}>Clé technique</Label>
                  <Input
                    id={`${prefix}-key`}
                    className="font-mono"
                    value={option.key}
                    onChange={(e) => updateOption(option.uid, { key: e.target.value, keyTouched: true })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${prefix}-price`}>Prix (FCFA)</Label>
                  <Input
                    id={`${prefix}-price`}
                    type="number"
                    min={0}
                    step={1}
                    value={option.price}
                    onChange={(e) => updateOption(option.uid, { price: e.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="self-end text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setOptions((prev) => prev.filter((o) => o.uid !== option.uid))}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">Retirer l&apos;option {option.name}</span>
                </Button>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${prefix}-desc`}>Description</Label>
                <Input
                  id={`${prefix}-desc`}
                  value={option.description}
                  onChange={(e) => updateOption(option.uid, { description: e.target.value })}
                />
              </div>
              <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <legend className="mb-1 text-sm font-medium">Formules compatibles</legend>
                {offers.map((offer) => (
                  <label key={offer.uid} className="inline-flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={option.offerKeys.includes(offer.key)}
                      onCheckedChange={(checked) =>
                        updateOption(option.uid, {
                          offerKeys: checked
                            ? [...option.offerKeys, offer.key]
                            : option.offerKeys.filter((k) => k !== offer.key),
                        })
                      }
                    />
                    {offer.name || offer.key}
                  </label>
                ))}
              </fieldset>
              <div className="flex items-center gap-3">
                <Switch
                  id={`${prefix}-active`}
                  checked={option.active}
                  onCheckedChange={(active) => updateOption(option.uid, { active })}
                />
                <Label htmlFor={`${prefix}-active`}>Proposée aux clients</Label>
              </div>
            </Card>
          )
        })}
        <Button
          type="button"
          variant="outline"
          className="gap-1.5"
          onClick={() =>
            setOptions((prev) => [
              ...prev,
              { uid: uid(), key: `option_${prev.length + 1}`, keyTouched: false, name: "", description: "", price: "0", offerKeys: [], active: true },
            ])
          }
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter une option
        </Button>
      </section>

      <div className="flex gap-3 border-t pt-5">
        <Button type="button" onClick={handleSave} disabled={disabled} className="gap-1.5">
          <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Enregistrement…" : "Enregistrer"}
        </Button>
        <Link href="/admin/demarches" className={buttonVariants({ variant: "ghost" })}>
          Annuler
        </Link>
      </div>
    </div>
  )
}
