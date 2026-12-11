"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Plus, Save, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { adminSaveActTemplates } from "@/app/actions/acts"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  ACT_BUILTIN_LABELS,
  ACT_BUILTINS,
  actSourceOptions,
  checkActMapping,
  listActMarkers,
  parseActTemplate,
  type ActMapping,
} from "@/lib/act-template"
import type { FormDefinition } from "@/lib/form-logic"
import { useHydrated } from "@/lib/use-hydrated"

export type ActTemplateOption = { id: string; title: string; content: string; published: boolean }
export type ActLinkValue = { templateId: string; label: string; format: "docx" | "pdf"; active: boolean; mapping: ActMapping }

type ELink = ActLinkValue & { uid: string }

/** Valeur du sélecteur quand le marqueur garde la clé de même nom (ou reste sans valeur). */
const SAME_KEY = "__meme_cle__"

const FORMAT_ITEMS = [
  { value: "docx", label: "Word (.docx)" },
  { value: "pdf", label: "PDF" },
]

/** Back-office « Modèles d'actes » d'une démarche (lot E1). */
export function ActTemplatesEditor({
  documentTypeId,
  documentTypeName,
  definition,
  templates,
  initialLinks,
}: {
  documentTypeId: string
  documentTypeName: string
  definition: FormDefinition
  templates: ActTemplateOption[]
  initialLinks: ActLinkValue[]
}) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [links, setLinks] = useState<ELink[]>(() => initialLinks.map((l, i) => ({ ...l, uid: `lien-${i}` })))
  const [adding, setAdding] = useState<string>("")
  const [saving, setSaving] = useState(false)

  const templatesById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates])
  const available = templates.filter((t) => !links.some((l) => l.templateId === t.id))
  const addItems = available.map((t) => ({ value: t.id, label: `${t.title}${t.published ? "" : " (interne)"}` }))

  const update = (uid: string, patch: Partial<ELink>) => setLinks((prev) => prev.map((l) => (l.uid === uid ? { ...l, ...patch } : l)))
  const move = (index: number, delta: number) =>
    setLinks((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(index + delta, 0, item)
      return next
    })

  function add() {
    const template = templatesById.get(adding)
    if (!template) return
    setLinks((prev) => [
      ...prev,
      { uid: crypto.randomUUID(), templateId: template.id, label: template.title.slice(0, 120), format: "docx", active: true, mapping: {} },
    ])
    setAdding("")
  }

  async function save() {
    setSaving(true)
    try {
      const result = await adminSaveActTemplates({
        documentTypeId,
        links: links.map((l) => ({
          templateId: l.templateId,
          label: l.label,
          format: l.format,
          active: l.active,
          mapping: Object.entries(l.mapping).map(([marker, source]) => ({ marker, source })),
        })),
      })
      if (!result.ok) return void toast.error(result.error)
      toast.success("Modèles d'actes enregistrés")
      router.refresh()
    } catch {
      toast.error("Erreur lors de l'enregistrement")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/demarches" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour aux démarches
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-3xl font-bold tracking-tight">Modèles d&apos;actes</h2>
            <p className="text-sm text-muted-foreground">{documentTypeName}</p>
          </div>
          <Button type="button" className="gap-1.5" onClick={save} disabled={!hydrated || saving}>
            <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      </div>

      <Card className="p-5 text-sm text-muted-foreground space-y-1">
        <p>
          Les actes sont générés depuis les réponses du questionnaire par l&apos;agent (« Générer les actes » sur la demande),
          relus, puis publiés comme documents finaux. Les modèles s&apos;écrivent dans{" "}
          <Link href="/admin/modeles" className="text-primary underline">
            Modèles
          </Link>{" "}
          (décochez « publié » pour un modèle à usage interne).
        </p>
        <p>
          Syntaxe : <code>{"{{cle}}"}</code>, <code>{"{{cle|lettres}}"}</code>, <code>{"{{#bloc}} … {{/bloc}}"}</code> (répété pour
          chaque élément), <code>{"{{#cle=Valeur}} … {{/cle}}"}</code> (condition), <code>{"{{^cle}} … {{/cle}}"}</code> (si vide),{" "}
          {ACT_BUILTINS.filter((b) => b !== "date").map((b, i) => (
            <span key={b}>
              {i > 0 && ", "}
              <code>{`{{${b}}}`}</code>
            </span>
          ))}
          .
        </p>
      </Card>

      {links.length === 0 && <p className="text-sm text-muted-foreground">Aucun modèle rattaché à cette démarche.</p>}

      {links.map((link, index) => {
        const template = templatesById.get(link.templateId)
        return (
          <LinkCard
            key={link.uid}
            link={link}
            template={template}
            definition={definition}
            first={index === 0}
            last={index === links.length - 1}
            onChange={(patch) => update(link.uid, patch)}
            onMove={(delta) => move(index, delta)}
            onRemove={() => setLinks((prev) => prev.filter((l) => l.uid !== link.uid))}
          />
        )
      })}

      <Card className="p-5">
        <Label htmlFor="act-template-add">Rattacher un modèle</Label>
        {addItems.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Tous les modèles sont déjà rattachés.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            <div className="min-w-64 flex-1">
              <Select items={addItems} value={adding} onValueChange={(v) => setAdding(v ?? "")}>
                <SelectTrigger id="act-template-add" className="w-full">
                  <SelectValue placeholder="Choisir un modèle" />
                </SelectTrigger>
                <SelectContent>
                  {addItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="button" variant="outline" className="gap-1.5" onClick={add} disabled={!adding}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter
            </Button>
          </div>
        )}
      </Card>
    </div>
  )
}

function LinkCard({
  link,
  template,
  definition,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  link: ELink
  template: ActTemplateOption | undefined
  definition: FormDefinition
  first: boolean
  last: boolean
  onChange: (patch: Partial<ELink>) => void
  onMove: (delta: number) => void
  onRemove: () => void
}) {
  const prefix = `lien-${link.uid}`
  const parsed = useMemo(() => (template ? parseActTemplate(template.content) : null), [template])
  const sources = useMemo(() => actSourceOptions(definition), [definition])
  const groupKeys = useMemo(() => new Set(definition.groups.map((g) => g.key)), [definition])
  const check = template ? checkActMapping(definition, template.content, link.mapping) : null

  // Section → bloc du questionnaire (alias de la correspondance ou même clé), sinon null.
  const groupOfSection = (section: string | null) => {
    if (!section) return null
    const target = link.mapping[section] ?? section
    return groupKeys.has(target) ? target : null
  }
  const markers = parsed?.ok ? listActMarkers(parsed.nodes) : []

  function setSource(mappingKey: string, value: string) {
    const mapping = { ...link.mapping }
    if (value === SAME_KEY) delete mapping[mappingKey]
    else mapping[mappingKey] = value
    onChange({ mapping })
  }

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">Modèle</p>
          <p className="font-medium">{template?.title ?? "Modèle introuvable"}</p>
        </div>
        <div className="flex gap-1">
          <Button type="button" variant="ghost" size="sm" aria-label="Monter" disabled={first} onClick={() => onMove(-1)}>
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="sm" aria-label="Descendre" disabled={last} onClick={() => onMove(1)}>
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="sm" className="text-destructive" aria-label="Retirer" onClick={onRemove}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${prefix}-label`}>Nom du document livré</Label>
          <Input id={`${prefix}-label`} value={link.label} maxLength={120} onChange={(e) => onChange({ label: e.target.value })} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${prefix}-format`}>Format par défaut</Label>
          <Select items={FORMAT_ITEMS} value={link.format} onValueChange={(v) => (v === "pdf" || v === "docx") && onChange({ format: v })}>
            <SelectTrigger id={`${prefix}-format`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FORMAT_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <Switch id={`${prefix}-active`} checked={link.active} onCheckedChange={(active) => onChange({ active })} />
        <Label htmlFor={`${prefix}-active`}>Généré avec « Générer les actes »</Label>
      </div>

      {parsed && !parsed.ok && (
        <p className="flex items-start gap-1.5 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Modèle invalide : {parsed.error}
        </p>
      )}

      {markers.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Correspondance des marqueurs</legend>
          <div className="space-y-2">
            {markers.map((marker) => {
              const group = groupOfSection(marker.section)
              const mappingKey = group && marker.section ? `${marker.section}.${marker.name}` : marker.name
              const options = sources.filter((s) =>
                group ? s.group === group || s.group === null : marker.kind === "section" ? s.group === null : !s.isGroup && s.group === null
              )
              const items = [
                { value: SAME_KEY, label: "Champ de même clé" },
                ...options.map((s) => ({ value: s.value, label: `${s.label} (${s.value})` })),
              ]
              const value = link.mapping[mappingKey] ?? SAME_KEY
              const id = `${prefix}-m-${mappingKey}`
              return (
                <div key={mappingKey} className="grid items-center gap-2 sm:grid-cols-[minmax(0,14rem)_1fr]">
                  <Label htmlFor={id} className="font-mono text-xs">
                    {marker.kind === "section" ? `{{#${marker.name}}}` : `{{${marker.name}}}`}
                    {group && marker.section ? <span className="ml-1 text-muted-foreground">dans {marker.section}</span> : null}
                  </Label>
                  <Select items={items} value={value} onValueChange={(v) => v && setSource(mappingKey, v)}>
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
                </div>
              )
            })}
          </div>
        </fieldset>
      )}

      {check && check.errors.length > 0 && <p className="text-xs text-destructive">{check.errors.join(" · ")}</p>}
      {check && check.errors.length === 0 && check.unresolved.length > 0 && (
        <p className="flex items-start gap-1.5 rounded-md bg-warning/15 p-2 text-xs text-foreground">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          Sans valeur dans le questionnaire, à compléter par l&apos;agent : {check.unresolved.map((m) => `[${m}]`).join(", ")}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Toujours disponibles : {Object.entries(ACT_BUILTIN_LABELS).filter(([k]) => k !== "date").map(([k, v]) => `{{${k}}} (${v.toLowerCase()})`).join(", ")}.
      </p>
    </Card>
  )
}
