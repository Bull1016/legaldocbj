"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eye,
  GripVertical,
  Layers,
  Plus,
  Repeat,
  Save,
  Sliders,
  Trash,
  X,
} from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { HelpTooltip } from "@/components/help-tooltip"
import { adminSaveQuestionnaire } from "@/app/actions/questionnaire"
import { RequestWizard } from "@/components/request-wizard/request-wizard"
import type { PricingCatalog } from "@/lib/pricing"
import { ConditionEditor, type ConditionSource } from "./condition-editor"
import type { FormDefinition, VisibleIf } from "@/lib/form-logic"
import { questionnaireSchema, toDraftDefinition, type QuestionnaireInput } from "@/lib/questionnaire-rules"
import { FIELD_PHASES, FIELD_TYPES, fieldTypeHasOptions, type FieldPhase, type FieldType } from "@/lib/status"
import { useHydrated } from "@/lib/use-hydrated"

// ---------------------------------------------------------------------------
// État de l'éditeur : étapes → éléments (champ ou bloc répétable) → champs du bloc
// ---------------------------------------------------------------------------

type EField = {
  uid: string
  id?: number
  label: string
  fieldKey: string
  /** Clé saisie à la main : on ne la déduit plus du libellé. */
  keyTouched: boolean
  fieldType: FieldType
  required: boolean
  options: string[]
  helpText: string
  placeholder: string
  phase: FieldPhase
  visibleIf: VisibleIf | null
}

type EGroup = {
  uid: string
  id?: number
  key: string
  label: string
  itemLabel: string
  minItems: number
  maxItems: number
  visibleIf: VisibleIf | null
  fields: EField[]
}

type EItem = { kind: "field"; field: EField } | { kind: "group"; group: EGroup }

type EStep = { uid: string; id?: number; title: string; description: string; items: EItem[] }

const FIELD_TYPE_ITEMS = FIELD_TYPES.map((t) => ({ value: t.value, label: t.label }))
const PHASE_ITEMS = FIELD_PHASES.map((p) => ({ value: p.value, label: p.label }))

const newUid = () => `n${crypto.randomUUID().slice(0, 8)}`

/** « Nom du gérant » → « nom_du_gerant ». */
function keyFromLabel(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64)
}

function toEditorField(f: FormDefinition["fields"][number]): EField {
  return {
    uid: `f${f.id}`,
    id: f.id,
    label: f.label,
    fieldKey: f.key,
    keyTouched: true,
    fieldType: f.type,
    required: f.required,
    options: f.options ?? [],
    helpText: f.helpText ?? "",
    placeholder: f.placeholder ?? "",
    phase: f.phase,
    visibleIf: f.visibleIf,
  }
}

/** Définition active → état de l'éditeur (étapes vides comprises). */
function toEditorState(def: FormDefinition): EStep[] {
  const stepIds = new Set(def.steps.map((s) => s.id))
  const groupIds = new Set(def.groups.map((g) => g.id))
  const itemsOf = (stepId: number | null) => {
    const inStep = (id: number | null) => (stepId === null ? id === null || !stepIds.has(id) : id === stepId)
    const entries: { sortOrder: number; tie: number; item: EItem }[] = []
    for (const g of def.groups.filter((g) => inStep(g.stepId))) {
      entries.push({
        sortOrder: g.sortOrder,
        tie: -g.id,
        item: {
          kind: "group",
          group: {
            uid: `g${g.id}`,
            id: g.id,
            key: g.key,
            label: g.label,
            itemLabel: g.itemLabel,
            minItems: g.minItems,
            maxItems: g.maxItems,
            visibleIf: g.visibleIf,
            fields: def.fields
              .filter((f) => f.groupId === g.id)
              .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
              .map(toEditorField),
          },
        },
      })
    }
    for (const f of def.fields.filter((f) => (f.groupId === null || !groupIds.has(f.groupId)) && inStep(f.stepId))) {
      entries.push({ sortOrder: f.sortOrder, tie: f.id, item: { kind: "field", field: toEditorField(f) } })
    }
    return entries.sort((a, b) => a.sortOrder - b.sortOrder || a.tie - b.tie).map((e) => e.item)
  }

  const steps: EStep[] = [...def.steps]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .map((s) => ({ uid: `s${s.id}`, id: s.id, title: s.title, description: s.description ?? "", items: itemsOf(s.id) }))
  const orphans = itemsOf(null)
  if (orphans.length > 0) steps.unshift({ uid: newUid(), title: "Informations", description: "", items: orphans })
  return steps
}

function serializeField(f: EField, stepRef: string, groupRef: string | null, index: number): QuestionnaireInput["fields"][number] {
  return {
    id: f.id,
    stepRef,
    groupRef,
    label: f.label,
    fieldKey: f.fieldKey,
    fieldType: f.fieldType,
    required: f.required,
    options: fieldTypeHasOptions(f.fieldType) ? f.options : undefined,
    helpText: f.helpText,
    placeholder: f.placeholder,
    visibleIf: f.visibleIf,
    phase: f.phase,
    sortOrder: (index + 1) * 10,
  }
}

function serialize(steps: EStep[]): QuestionnaireInput {
  const out: QuestionnaireInput = { steps: [], groups: [], fields: [] }
  for (const step of steps) {
    out.steps.push({ ref: step.uid, id: step.id, title: step.title, description: step.description })
    step.items.forEach((item, index) => {
      if (item.kind === "field") {
        out.fields.push(serializeField(item.field, step.uid, null, index))
        return
      }
      const g = item.group
      out.groups!.push({
        ref: g.uid,
        id: g.id,
        stepRef: step.uid,
        key: g.key,
        label: g.label,
        itemLabel: g.itemLabel,
        minItems: g.minItems,
        maxItems: g.maxItems,
        visibleIf: g.visibleIf,
        sortOrder: (index + 1) * 10,
      })
      g.fields.forEach((f, j) => out.fields.push(serializeField(f, step.uid, g.uid, j)))
    })
  }
  return out
}

/** Champs dans l'ordre du questionnaire, avec leur bloc éventuel. */
function flatten(steps: EStep[]) {
  const nodes: { uid: string; field?: EField; groupUid: string | null }[] = []
  for (const step of steps) {
    for (const item of step.items) {
      if (item.kind === "field") nodes.push({ uid: item.field.uid, field: item.field, groupUid: null })
      else {
        nodes.push({ uid: item.group.uid, groupUid: null })
        for (const f of item.group.fields) nodes.push({ uid: f.uid, field: f, groupUid: item.group.uid })
      }
    }
  }
  return nodes
}

/** Champs utilisables dans la condition d'un élément : placés avant, hors fichier, même bloc pour un champ de bloc. */
function conditionSources(steps: EStep[], uid: string, groupUid: string | null): ConditionSource[] {
  const nodes = flatten(steps)
  const at = nodes.findIndex((n) => n.uid === uid)
  return nodes
    .slice(0, Math.max(0, at))
    .filter((n) => n.field && n.field.fieldType !== "file" && n.field.fieldKey && (n.groupUid === null || n.groupUid === groupUid))
    .map((n) => ({ key: n.field!.fieldKey, label: n.field!.label || n.field!.fieldKey, type: n.field!.fieldType, options: n.field!.options }))
}

function newField(): EField {
  return {
    uid: newUid(),
    label: "",
    fieldKey: "",
    keyTouched: false,
    fieldType: "text",
    required: true,
    options: [],
    helpText: "",
    placeholder: "",
    phase: "questionnaire",
    visibleIf: null,
  }
}

// ---------------------------------------------------------------------------
// Composant
// ---------------------------------------------------------------------------

export function QuestionnaireEditor({
  documentTypeId,
  documentTypeName,
  definition,
  pricing,
}: {
  documentTypeId: string
  documentTypeName: string
  definition: FormDefinition
  /** Formules de la démarche : l'aperçu montre aussi l'écran « Formule ». */
  pricing: PricingCatalog
}) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [steps, setSteps] = useState<EStep[]>(() => toEditorState(definition))
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const [saving, setSaving] = useState(false)
  const [dragging, setDragging] = useState<number | null>(null)
  const [tab, setTab] = useState<string>("edit")

  const payload = useMemo(() => serialize(steps), [steps])
  const check = useMemo(() => questionnaireSchema.safeParse(payload), [payload])
  const preview = useMemo(() => (check.success ? toDraftDefinition(check.data) : null), [check])

  // --- Mutations immuables de l'arbre ---

  function mapSteps(fn: (steps: EStep[]) => EStep[]) {
    setSteps((prev) => fn(prev.map((s) => ({ ...s, items: [...s.items] }))))
  }

  function updateField(uid: string, patch: Partial<EField>) {
    const apply = (f: EField): EField => {
      if (f.uid !== uid) return f
      const next = { ...f, ...patch }
      if (patch.label !== undefined && !f.keyTouched) next.fieldKey = keyFromLabel(patch.label)
      if (patch.fieldType === "file" && f.fieldType !== "file") next.phase = "documents"
      return next
    }
    mapSteps((all) =>
      all.map((s) => ({
        ...s,
        items: s.items.map((item) =>
          item.kind === "field"
            ? { kind: "field", field: apply(item.field) }
            : { kind: "group", group: { ...item.group, fields: item.group.fields.map(apply) } }
        ),
      }))
    )
  }

  function updateGroup(uid: string, patch: Partial<EGroup>) {
    mapSteps((all) =>
      all.map((s) => ({
        ...s,
        items: s.items.map((item) => (item.kind === "group" && item.group.uid === uid ? { kind: "group", group: { ...item.group, ...patch } } : item)),
      }))
    )
  }

  function updateStep(uid: string, patch: Partial<EStep>) {
    mapSteps((all) => all.map((s) => (s.uid === uid ? { ...s, ...patch } : s)))
  }

  function toggle(uid: string, value?: boolean) {
    setOpen((prev) => {
      const next = new Set(prev)
      if (value ?? !next.has(uid)) next.add(uid)
      else next.delete(uid)
      return next
    })
  }

  function addStep() {
    mapSteps((all) => [...all, { uid: newUid(), title: `Étape ${all.length + 1}`, description: "", items: [] }])
  }

  function moveStep(from: number, to: number) {
    if (to < 0 || to >= steps.length || from === to) return
    mapSteps((all) => {
      const copy = [...all]
      const [moved] = copy.splice(from, 1)
      copy.splice(to, 0, moved)
      return copy
    })
  }

  function removeStep(uid: string) {
    mapSteps((all) => all.filter((s) => s.uid !== uid))
  }

  function addField(stepUid: string, groupUid?: string) {
    const field = newField()
    mapSteps((all) =>
      all.map((s) => {
        if (s.uid !== stepUid) return s
        if (!groupUid) return { ...s, items: [...s.items, { kind: "field", field }] }
        return {
          ...s,
          items: s.items.map((item) =>
            item.kind === "group" && item.group.uid === groupUid
              ? { kind: "group", group: { ...item.group, fields: [...item.group.fields, field] } }
              : item
          ),
        }
      })
    )
    toggle(field.uid, true)
  }

  function addGroup(stepUid: string) {
    const field = newField()
    const group: EGroup = {
      uid: newUid(),
      key: "",
      label: "",
      itemLabel: "",
      minItems: 1,
      maxItems: 10,
      visibleIf: null,
      fields: [field],
    }
    mapSteps((all) => all.map((s) => (s.uid === stepUid ? { ...s, items: [...s.items, { kind: "group", group }] } : s)))
    toggle(group.uid, true)
    toggle(field.uid, true)
  }

  /** Retire un champ ou un bloc où qu'il soit ; renvoie l'élément retiré. */
  function detach(all: EStep[], uid: string): EItem | null {
    for (const s of all) {
      const index = s.items.findIndex((i) => (i.kind === "field" ? i.field.uid : i.group.uid) === uid)
      if (index >= 0) return s.items.splice(index, 1)[0]
      for (const [gi, item] of s.items.entries()) {
        if (item.kind !== "group") continue
        const fi = item.group.fields.findIndex((f) => f.uid === uid)
        if (fi >= 0) {
          const fields = [...item.group.fields]
          const [field] = fields.splice(fi, 1)
          s.items[gi] = { kind: "group", group: { ...item.group, fields } }
          return { kind: "field", field }
        }
      }
    }
    return null
  }

  function removeItem(uid: string) {
    mapSteps((all) => {
      detach(all, uid)
      return all
    })
  }

  /** Monte / descend un champ ou un bloc dans sa liste (étape ou bloc). */
  function shift(uid: string, delta: -1 | 1) {
    mapSteps((all) => {
      for (const s of all) {
        const index = s.items.findIndex((i) => (i.kind === "field" ? i.field.uid : i.group.uid) === uid)
        if (index >= 0) {
          const to = index + delta
          if (to < 0 || to >= s.items.length) return all
          ;[s.items[index], s.items[to]] = [s.items[to], s.items[index]]
          return all
        }
        for (const [gi, item] of s.items.entries()) {
          if (item.kind !== "group") continue
          const fi = item.group.fields.findIndex((f) => f.uid === uid)
          if (fi < 0) continue
          const to = fi + delta
          if (to < 0 || to >= item.group.fields.length) return all
          const fields = [...item.group.fields]
          ;[fields[fi], fields[to]] = [fields[to], fields[fi]]
          s.items[gi] = { kind: "group", group: { ...item.group, fields } }
          return all
        }
      }
      return all
    })
  }

  /** Déplace un champ vers une étape (« s:<uid> ») ou un bloc (« g:<uid> »), en fin de liste. */
  function relocate(uid: string, target: string) {
    mapSteps((all) => {
      const item = detach(all, uid)
      if (!item) return all
      const [kind, targetUid] = target.split(":")
      for (const s of all) {
        if (kind === "s" && s.uid === targetUid) {
          s.items.push(item)
          return all
        }
        for (const [gi, it] of s.items.entries()) {
          if (kind === "g" && it.kind === "group" && it.group.uid === targetUid && item.kind === "field") {
            s.items[gi] = { kind: "group", group: { ...it.group, fields: [...it.group.fields, item.field] } }
            return all
          }
        }
      }
      return all
    })
  }

  const destinations = steps.flatMap((s, i) => [
    { value: `s:${s.uid}`, label: `Étape ${i + 1} · ${s.title || "sans titre"}` },
    ...s.items.flatMap((item) =>
      item.kind === "group" ? [{ value: `g:${item.group.uid}`, label: `   Bloc · ${item.group.label || "sans libellé"}` }] : []
    ),
  ])

  async function handleSave() {
    if (!check.success) {
      toast.error(check.error.issues[0]?.message ?? "Questionnaire invalide")
      return
    }
    setSaving(true)
    try {
      const result = await adminSaveQuestionnaire(documentTypeId, payload)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Questionnaire enregistré")
      router.push("/admin/demarches")
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur d'enregistrement")
    } finally {
      setSaving(false)
    }
  }

  // --- Rendu d'un champ ---

  function renderField(field: EField, ctx: { stepUid: string; groupUid: string | null; index: number; count: number }) {
    const isOpen = open.has(field.uid)
    const idp = `f-${field.uid}`
    const typeLabel = FIELD_TYPES.find((t) => t.value === field.fieldType)?.label ?? field.fieldType
    const currentLocation = ctx.groupUid ? `g:${ctx.groupUid}` : `s:${ctx.stepUid}`
    return (
      <div key={field.uid} className="rounded-lg border bg-card">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => toggle(field.uid)}
            aria-expanded={isOpen}
            aria-label={`${isOpen ? "Replier" : "Déplier"} le champ ${field.label || "sans libellé"}`}
          >
            {isOpen ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => toggle(field.uid)}>
            <span className="block truncate text-sm font-medium">{field.label.trim() || "Nouveau champ"}</span>
            <span className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
              <span>{typeLabel}</span>
              {field.fieldKey && <span className="font-mono">· {field.fieldKey}</span>}
              {field.required && <span>· obligatoire</span>}
              {field.visibleIf && <span className="text-primary">· conditionnel</span>}
              {field.phase === "documents" && <span>· après paiement</span>}
            </span>
          </button>
          <Button type="button" variant="ghost" size="icon-sm" disabled={ctx.index === 0} onClick={() => shift(field.uid, -1)} aria-label="Monter">
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={ctx.index === ctx.count - 1}
            onClick={() => shift(field.uid, 1)}
            aria-label="Descendre"
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => removeItem(field.uid)}
            aria-label={`Supprimer le champ ${field.label || "sans libellé"}`}
          >
            <Trash className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {isOpen && (
          <div className="flex flex-col gap-5 border-t px-4 py-4">
            <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${idp}-label`}>Libellé (affiché au client)</Label>
                <Input
                  id={`${idp}-label`}
                  placeholder="Ex : Nom du gérant"
                  value={field.label}
                  onChange={(e) => updateField(field.uid, { label: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1.5">
                  <Label htmlFor={`${idp}-key`}>Clé technique</Label>
                  <HelpTooltip field="Clé technique">
                    Identifiant unique du champ, sans espace (lettres, chiffres, _ et -). Déduite du libellé tant que vous ne
                    la modifiez pas. Les conditions et les futurs actes générés s&apos;y réfèrent.
                  </HelpTooltip>
                </div>
                <Input
                  id={`${idp}-key`}
                  className="font-mono"
                  placeholder="nom_du_gerant"
                  value={field.fieldKey}
                  onChange={(e) => updateField(field.uid, { fieldKey: e.target.value, keyTouched: true })}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${idp}-type`}>Type de saisie</Label>
                <Select items={FIELD_TYPE_ITEMS} value={field.fieldType} onValueChange={(v) => v && updateField(field.uid, { fieldType: v as FieldType })}>
                  <SelectTrigger id={`${idp}-type`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FIELD_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1.5">
                  <Label htmlFor={`${idp}-phase`}>Moment de la saisie</Label>
                  <HelpTooltip field="Moment de la saisie">
                    Questionnaire : rempli avant le paiement. Pièces : justificatifs demandés après le paiement (décision D1,
                    appliquée par le parcours sans compte).
                  </HelpTooltip>
                </div>
                <Select items={PHASE_ITEMS} value={field.phase} onValueChange={(v) => v && updateField(field.uid, { phase: v as FieldPhase })}>
                  <SelectTrigger id={`${idp}-phase`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FIELD_PHASES.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${idp}-help`}>Texte d&apos;aide</Label>
                <Input
                  id={`${idp}-help`}
                  placeholder="Ex : Tel qu'indiqué sur la pièce d'identité."
                  value={field.helpText}
                  onChange={(e) => updateField(field.uid, { helpText: e.target.value })}
                />
              </div>
              {field.fieldType !== "file" && field.fieldType !== "checkbox" && field.fieldType !== "radio" && field.fieldType !== "multiselect" && (
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`${idp}-ph`}>Exemple de saisie (facultatif)</Label>
                  <Input
                    id={`${idp}-ph`}
                    placeholder="Ex : Jean Dupont"
                    value={field.placeholder}
                    onChange={(e) => updateField(field.uid, { placeholder: e.target.value })}
                  />
                </div>
              )}
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${idp}-move`}>Emplacement</Label>
                <Select items={destinations} value={currentLocation} onValueChange={(v) => v && v !== currentLocation && relocate(field.uid, v)}>
                  <SelectTrigger id={`${idp}-move`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {destinations.map((d) => (
                      <SelectItem key={d.value} value={d.value}>
                        {d.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {fieldTypeHasOptions(field.fieldType) && (
              <OptionsEditor
                inputId={`${idp}-options`}
                options={field.options}
                onChange={(options) => updateField(field.uid, { options })}
              />
            )}

            <div className="flex items-center gap-3">
              <Switch id={`${idp}-req`} checked={field.required} onCheckedChange={(checked) => updateField(field.uid, { required: checked })} />
              <Label htmlFor={`${idp}-req`} className="cursor-pointer text-sm font-medium">
                {field.fieldType === "checkbox" ? "La case doit être cochée pour valider" : "Champ obligatoire (quand il est affiché)"}
              </Label>
            </div>

            <ConditionEditor
              idPrefix={idp}
              subject="ce champ"
              value={field.visibleIf}
              sources={conditionSources(steps, field.uid, ctx.groupUid)}
              onChange={(visibleIf) => updateField(field.uid, { visibleIf })}
            />
          </div>
        )}
      </div>
    )
  }

  function renderGroup(group: EGroup, step: EStep, index: number) {
    const isOpen = open.has(group.uid)
    const idp = `g-${group.uid}`
    return (
      <div key={group.uid} className="rounded-lg border-2 border-dashed border-primary/30 bg-primary/5">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => toggle(group.uid)}
            aria-expanded={isOpen}
            aria-label={`${isOpen ? "Replier" : "Déplier"} les réglages du bloc ${group.label || "sans libellé"}`}
          >
            {isOpen ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
          <Repeat className="h-4 w-4 text-primary" aria-hidden="true" />
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => toggle(group.uid)}>
            <span className="block truncate text-sm font-semibold">{group.label.trim() || "Nouveau bloc répétable"}</span>
            <span className="text-xs text-muted-foreground">
              Bloc répétable · {group.minItems} à {group.maxItems} {group.itemLabel || "éléments"}
              {group.visibleIf && <span className="text-primary"> · conditionnel</span>}
            </span>
          </button>
          <Button type="button" variant="ghost" size="icon-sm" disabled={index === 0} onClick={() => shift(group.uid, -1)} aria-label="Monter le bloc">
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={index === step.items.length - 1}
            onClick={() => shift(group.uid, 1)}
            aria-label="Descendre le bloc"
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => removeItem(group.uid)}
            aria-label={`Supprimer le bloc ${group.label || "sans libellé"} et ses champs`}
          >
            <Trash className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {isOpen && (
          <div className="flex flex-col gap-4 border-t border-primary/20 px-4 py-4">
            <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${idp}-label`}>Titre du bloc</Label>
                <Input
                  id={`${idp}-label`}
                  placeholder="Ex : Associés"
                  value={group.label}
                  onChange={(e) =>
                    updateGroup(group.uid, {
                      label: e.target.value,
                      ...(group.id === undefined ? { key: keyFromLabel(e.target.value) } : {}),
                    })
                  }
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${idp}-item`}>Nom d&apos;un élément</Label>
                <Input
                  id={`${idp}-item`}
                  placeholder="Ex : Associé"
                  value={group.itemLabel}
                  onChange={(e) => updateGroup(group.uid, { itemLabel: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${idp}-key`}>Clé technique du bloc</Label>
                <Input id={`${idp}-key`} className="font-mono" value={group.key} onChange={(e) => updateGroup(group.uid, { key: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`${idp}-min`}>Minimum</Label>
                  <Input
                    id={`${idp}-min`}
                    type="number"
                    min={0}
                    max={50}
                    value={group.minItems}
                    onChange={(e) => updateGroup(group.uid, { minItems: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`${idp}-max`}>Maximum</Label>
                  <Input
                    id={`${idp}-max`}
                    type="number"
                    min={1}
                    max={50}
                    value={group.maxItems}
                    onChange={(e) => updateGroup(group.uid, { maxItems: Math.max(1, Math.trunc(Number(e.target.value) || 1)) })}
                  />
                </div>
              </div>
            </div>
            <ConditionEditor
              idPrefix={idp}
              subject="ce bloc"
              value={group.visibleIf}
              sources={conditionSources(steps, group.uid, null)}
              onChange={(visibleIf) => updateGroup(group.uid, { visibleIf })}
            />
          </div>
        )}

        <div className="flex flex-col gap-2 px-3 pb-3">
          {group.fields.map((f, j) => renderField(f, { stepUid: step.uid, groupUid: group.uid, index: j, count: group.fields.length }))}
          <Button type="button" variant="ghost" size="sm" className="w-fit gap-1.5" onClick={() => addField(step.uid, group.uid)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Ajouter un champ au bloc
          </Button>
        </div>
      </div>
    )
  }

  const fieldCount = payload.fields.length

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
            <h2 className="font-serif text-3xl font-bold tracking-tight">Questionnaire</h2>
            <p className="text-muted-foreground">
              Démarche : <span className="font-semibold text-foreground">{documentTypeName}</span> · {steps.length} étape
              {steps.length > 1 ? "s" : ""}, {fieldCount} champ{fieldCount > 1 ? "s" : ""}
            </p>
          </div>
          <Button type="button" onClick={handleSave} disabled={saving || !hydrated} className="gap-1.5">
            <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Enregistrement…" : "Enregistrer le questionnaire"}
          </Button>
        </div>
        {!check.success && fieldCount > 0 && (
          <p className="text-sm text-warning" role="status">
            À corriger avant d&apos;enregistrer : {check.error.issues[0]?.message}
          </p>
        )}
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList>
          <TabsTrigger value="edit" className="gap-1.5">
            <Sliders className="h-4 w-4" aria-hidden="true" /> Construction
          </TabsTrigger>
          <TabsTrigger value="preview" className="gap-1.5">
            <Eye className="h-4 w-4" aria-hidden="true" /> Aperçu client
          </TabsTrigger>
        </TabsList>

        <TabsContent value="edit" className="mt-4 space-y-5">
          {steps.length === 0 ? (
            <Card className="flex flex-col items-center justify-center border-dashed p-12 text-center text-muted-foreground">
              <Layers className="mb-3 h-12 w-12 text-muted-foreground/30" aria-hidden="true" />
              <p className="text-base font-semibold">Aucune étape</p>
              <p className="mt-1 max-w-sm text-sm">
                Le client verra directement le récapitulatif. Ajoutez une étape pour lui demander des informations.
              </p>
              <Button onClick={addStep} type="button" variant="outline" className="mt-4 gap-1.5">
                <Plus className="h-4 w-4" aria-hidden="true" /> Créer la première étape
              </Button>
            </Card>
          ) : (
            steps.map((step, stepIndex) => (
              <Card
                key={step.uid}
                className={`gap-0 p-0 transition-opacity ${dragging === stepIndex ? "opacity-50" : ""}`}
                onDragOver={(e) => {
                  if (dragging !== null) e.preventDefault()
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (dragging !== null) moveStep(dragging, stepIndex)
                  setDragging(null)
                }}
              >
                <div className="flex items-start gap-2 border-b px-4 py-3">
                  <span
                    draggable
                    onDragStart={(e) => {
                      setDragging(stepIndex)
                      e.dataTransfer.effectAllowed = "move"
                    }}
                    onDragEnd={() => setDragging(null)}
                    className="mt-2 cursor-grab text-muted-foreground active:cursor-grabbing"
                    title="Glisser pour réordonner les étapes"
                    aria-hidden="true"
                  >
                    <GripVertical className="h-5 w-5" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Étape {stepIndex + 1}
                      </span>
                      <Input
                        aria-label={`Titre de l'étape ${stepIndex + 1}`}
                        className="h-8 font-semibold"
                        value={step.title}
                        onChange={(e) => updateStep(step.uid, { title: e.target.value })}
                      />
                    </div>
                    <Input
                      aria-label={`Description de l'étape ${stepIndex + 1}`}
                      className="h-8 text-sm"
                      placeholder="Description (facultatif) : ce que le client doit préparer pour cette étape"
                      value={step.description}
                      onChange={(e) => updateStep(step.uid, { description: e.target.value })}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={stepIndex === 0}
                    onClick={() => moveStep(stepIndex, stepIndex - 1)}
                    aria-label={`Monter l'étape ${stepIndex + 1}`}
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={stepIndex === steps.length - 1}
                    onClick={() => moveStep(stepIndex, stepIndex + 1)}
                    aria-label={`Descendre l'étape ${stepIndex + 1}`}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={step.items.length > 0}
                    title={step.items.length > 0 ? "Déplacez ou supprimez d'abord les champs de l'étape" : undefined}
                    onClick={() => removeStep(step.uid)}
                    aria-label={`Supprimer l'étape ${stepIndex + 1}`}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>

                <div className="flex flex-col gap-2 px-4 py-4">
                  {step.items.length === 0 && <p className="text-sm text-muted-foreground">Étape vide : elle ne sera pas montrée au client.</p>}
                  {step.items.map((item, index) =>
                    item.kind === "field"
                      ? renderField(item.field, { stepUid: step.uid, groupUid: null, index, count: step.items.length })
                      : renderGroup(item.group, step, index)
                  )}
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => addField(step.uid)}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Ajouter un champ
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => addGroup(step.uid)}>
                      <Repeat className="h-3.5 w-3.5" aria-hidden="true" /> Ajouter un bloc répétable
                    </Button>
                  </div>
                </div>
              </Card>
            ))
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={addStep} className="gap-1.5">
              <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter une étape
            </Button>
            <Button type="button" onClick={handleSave} disabled={saving || !hydrated} className="gap-1.5">
              <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Enregistrement…" : "Enregistrer le questionnaire"}
            </Button>
            <Link href="/admin/demarches" className={buttonVariants({ variant: "ghost" })}>
              Annuler
            </Link>
          </div>
        </TabsContent>

        <TabsContent value="preview" className="mt-4">
          <Card className="max-w-3xl p-6">
            <p className="mb-5 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              Aperçu du questionnaire tel que le client le verra, avec les modifications non enregistrées. Rien n&apos;est
              enregistré ni envoyé depuis cet aperçu.
            </p>
            {preview ? (
              <RequestWizard
                key={JSON.stringify(payload)}
                preview
                userId="apercu"
                documentTypeId={documentTypeId}
                definition={preview}
                pricing={pricing}
                autosave={false}
              />
            ) : (
              <p className="text-sm text-warning">Aperçu indisponible : {check.success ? "" : check.error.issues[0]?.message}</p>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** Options d'une liste (pastilles) : Entrée ou virgule pour ajouter. */
function OptionsEditor({ inputId, options, onChange }: { inputId: string; options: string[]; onChange: (options: string[]) => void }) {
  const [draft, setDraft] = useState("")

  function add() {
    const value = draft.trim()
    if (value && !options.includes(value)) onChange([...options, value])
    setDraft("")
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={inputId}>Options proposées</Label>
      <div className="flex min-h-10 flex-wrap gap-1.5 rounded-md border border-input bg-background p-2">
        {options.map((opt) => (
          <span
            key={opt}
            className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary"
          >
            {opt}
            <button
              type="button"
              onClick={() => onChange(options.filter((o) => o !== opt))}
              className="text-primary/60 transition-colors hover:text-primary"
              aria-label={`Supprimer l'option ${opt}`}
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={inputId}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault()
              add()
            }
          }}
          onBlur={() => draft.trim() && add()}
          placeholder={options.length === 0 ? "Tapez une option puis Entrée…" : "Ajouter…"}
          className="min-w-[8rem] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <span className="text-xs text-muted-foreground">Appuyez sur Entrée ou virgule pour ajouter chaque option.</span>
    </div>
  )
}
