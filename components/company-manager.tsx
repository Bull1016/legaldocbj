"use client"

import { useHydrated } from "@/lib/use-hydrated"
import { useState } from "react"
import { useConfirm } from "@/components/confirm-dialog"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Building2, CalendarClock, Check, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  deleteObligationAction,
  saveCompanyAction,
  saveObligationAction,
  setObligationDoneAction,
} from "@/app/actions/company"
import type { ActionResult } from "@/lib/action-result"
import { COMPANY_STATUSES, COMPANY_STATUS_LABELS, LEGAL_FORMS, OBLIGATION_CATEGORIES, companyStatusLabel } from "@/lib/company"
import { cn } from "@/lib/utils"

type Company = {
  id: string
  name: string
  legalForm: string
  status: string
  rccm: string | null
  ifu: string | null
  capital: number | null
  address: string | null
  city: string | null
}

type Obligation = {
  id: string
  companyId: string
  title: string
  description: string | null
  category: string
  dueDate: string // ISO
  status: string
  /** Calculé côté serveur à la requête. */
  overdue: boolean
}

function useRun() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  // Boutons inactifs tant que React n'a pas hydraté la page (pas d'envoi HTML natif).
  const hydrated = useHydrated()
  async function run(action: () => Promise<ActionResult<unknown>>, success: string, after?: () => void) {
    setBusy(true)
    try {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(success)
      after?.()
      router.refresh()
    } catch {
      toast.error("Une erreur est survenue")
    } finally {
      setBusy(false)
    }
  }
  return { busy: busy || !hydrated, run }
}

function SimpleSelect({
  id,
  value,
  onChange,
  items,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  items: { value: string; label: string }[]
}) {
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function CompanyForm({ initial, onDone }: { initial?: Company; onDone: () => void }) {
  const { busy, run } = useRun()
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    legalForm: initial?.legalForm ?? "SARL",
    status: initial?.status ?? "in_creation",
    rccm: initial?.rccm ?? "",
    ifu: initial?.ifu ?? "",
    capital: String(initial?.capital ?? 0),
    address: initial?.address ?? "",
    city: initial?.city ?? "Cotonou",
  })
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }))
  const prefix = initial ? `company-${initial.id}` : "company-new"

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault()
        run(
          () =>
            saveCompanyAction({
              id: initial?.id,
              name: form.name,
              legalForm: form.legalForm as (typeof LEGAL_FORMS)[number],
              status: form.status as (typeof COMPANY_STATUSES)[number],
              rccm: form.rccm,
              ifu: form.ifu.replace(/\s/g, ""),
              capital: Number.parseInt(form.capital.replace(/\s/g, ""), 10) || 0,
              address: form.address,
              city: form.city,
            }),
          "Entreprise enregistrée",
          onDone
        )
      }}
    >
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${prefix}-name`}>Dénomination sociale</Label>
        <Input id={`${prefix}-name`} value={form.name} onChange={(e) => set("name")(e.target.value)} required maxLength={200} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-form`}>Forme juridique</Label>
        <SimpleSelect
          id={`${prefix}-form`}
          value={form.legalForm}
          onChange={set("legalForm")}
          items={LEGAL_FORMS.map((f) => ({ value: f, label: f }))}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-status`}>Situation</Label>
        <SimpleSelect
          id={`${prefix}-status`}
          value={form.status}
          onChange={set("status")}
          items={COMPANY_STATUSES.map((s) => ({ value: s, label: COMPANY_STATUS_LABELS[s] }))}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-rccm`}>N° RCCM</Label>
        <Input id={`${prefix}-rccm`} value={form.rccm} onChange={(e) => set("rccm")(e.target.value)} maxLength={50} placeholder="RB/COT/…" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-ifu`}>N° IFU</Label>
        <Input id={`${prefix}-ifu`} value={form.ifu} onChange={(e) => set("ifu")(e.target.value)} inputMode="numeric" placeholder="13 chiffres" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-capital`}>Capital social (FCFA)</Label>
        <Input id={`${prefix}-capital`} value={form.capital} onChange={(e) => set("capital")(e.target.value)} inputMode="numeric" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${prefix}-city`}>Ville</Label>
        <Input id={`${prefix}-city`} value={form.city} onChange={(e) => set("city")(e.target.value)} maxLength={100} />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`${prefix}-address`}>Siège social</Label>
        <Input id={`${prefix}-address`} value={form.address} onChange={(e) => set("address")(e.target.value)} maxLength={300} />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Enregistrement…" : "Enregistrer"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Annuler
        </Button>
      </div>
    </form>
  )
}

function ObligationForm({ companyId, onDone }: { companyId: string; onDone: () => void }) {
  const { busy, run } = useRun()
  const [title, setTitle] = useState("")
  const [category, setCategory] = useState<string>("Fiscale")
  const [dueDate, setDueDate] = useState("")
  return (
    <form
      className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-[1fr_10rem_10rem_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault()
        run(
          () =>
            saveObligationAction({
              companyId,
              title,
              category: category as (typeof OBLIGATION_CATEGORIES)[number],
              dueDate,
            }),
          "Échéance ajoutée",
          onDone
        )
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`obl-title-${companyId}`}>Intitulé</Label>
        <Input
          id={`obl-title-${companyId}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={200}
          placeholder="Ex : Déclaration TPS"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`obl-cat-${companyId}`}>Type</Label>
        <SimpleSelect
          id={`obl-cat-${companyId}`}
          value={category}
          onChange={setCategory}
          items={OBLIGATION_CATEGORIES.map((c) => ({ value: c, label: c }))}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`obl-date-${companyId}`}>Échéance</Label>
        <Input id={`obl-date-${companyId}`} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
      </div>
      <Button type="submit" disabled={busy}>
        Ajouter
      </Button>
    </form>
  )
}

function ObligationRow({ item }: { item: Obligation }) {
  const { busy, run } = useRun()
  const [confirm, confirmDialog] = useConfirm()
  const due = new Date(item.dueDate)
  const done = item.status === "completed"
  const overdue = !done && item.overdue
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      {confirmDialog}
      <div className="min-w-0">
        <p className={cn("font-medium", done && "text-muted-foreground line-through")}>{item.title}</p>
        <p className="text-xs text-muted-foreground">
          {item.category} · {due.toLocaleDateString("fr-FR", { timeZone: "UTC" })}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-xs font-medium",
            done ? "bg-success/15 text-success" : overdue ? "bg-destructive/15 text-destructive" : "bg-warning/15 text-warning"
          )}
        >
          {done ? "Faite" : overdue ? "En retard" : "À venir"}
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          aria-label={done ? "Marquer comme à faire" : "Marquer comme faite"}
          onClick={() => run(() => setObligationDoneAction(item.id, !done), done ? "Échéance rouverte" : "Échéance faite")}
        >
          {done ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          aria-label="Supprimer l'échéance"
          onClick={async () => {
            const ok = await confirm({
              title: `Supprimer « ${item.title} » ?`,
              confirmLabel: "Supprimer l'échéance",
              destructive: true,
            })
            if (ok) run(() => deleteObligationAction(item.id), "Échéance supprimée")
          }}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </li>
  )
}

function CompanyCard({ item, obligations }: { item: Company; obligations: Obligation[] }) {
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  return (
    <Card className="space-y-5 p-6">
      {editing ? (
        <CompanyForm initial={item} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-semibold">{item.name}</h3>
            <p className="text-sm text-muted-foreground">
              {item.legalForm} · {companyStatusLabel(item.status)} · {item.city}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-xs sm:grid-cols-3">
              <dt className="text-muted-foreground">RCCM</dt>
              <dd className="sm:col-span-2">{item.rccm || "—"}</dd>
              <dt className="text-muted-foreground">IFU</dt>
              <dd className="sm:col-span-2">{item.ifu || "—"}</dd>
              <dt className="text-muted-foreground">Capital</dt>
              <dd className="sm:col-span-2">{(item.capital ?? 0).toLocaleString("fr-FR")} FCFA</dd>
            </dl>
          </div>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Modifier
          </Button>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" /> Calendrier des obligations
          </h4>
          {!adding && (
            <Button size="sm" variant="ghost" className="gap-1" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter
            </Button>
          )}
        </div>
        {adding && <ObligationForm companyId={item.id} onDone={() => setAdding(false)} />}
        {obligations.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune échéance. Ajoutez vos déclarations fiscales, cotisations CNSS ou AGO : un rappel vous est envoyé 7 jours
            avant.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {obligations.map((o) => (
              <ObligationRow key={o.id} item={o} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}

export function CompanyManager({ companies, obligations }: { companies: Company[]; obligations: Obligation[] }) {
  const [creating, setCreating] = useState(companies.length === 0)
  return (
    <div className="space-y-6">
      {companies.map((c) => (
        <CompanyCard key={c.id} item={c} obligations={obligations.filter((o) => o.companyId === c.id)} />
      ))}
      {creating ? (
        <Card className="p-6">
          <h3 className="mb-4 flex items-center gap-2 font-serif text-lg font-semibold">
            <Building2 className="h-5 w-5 text-primary" aria-hidden="true" /> Nouvelle entreprise
          </h3>
          <CompanyForm onDone={() => setCreating(false)} />
        </Card>
      ) : (
        <Button variant="outline" className="gap-1.5" onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter une entreprise
        </Button>
      )}
    </div>
  )
}
