"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { HelpTooltip } from "@/components/help-tooltip"
import {
  TemplateFieldsTable,
  fieldKeyError,
  toFieldRows,
  toTemplateFields,
  type FieldRow,
} from "@/components/template-fields-table"
import { useHydrated } from "@/lib/use-hydrated"
import { createCategoryAction } from "@/app/actions/categories"
import { saveLegalTemplateAction } from "@/app/actions/content"
import { CategoryCombobox, type CategoryOption } from "@/components/category-combobox"
import type { TemplateField } from "@/lib/db/schema"

export function TemplateEditor({
  template,
  categories,
}: {
  categories: CategoryOption[]
  template?: {
    id: string
    title: string
    categoryId: number | null
    description: string | null
    fields: TemplateField[] | null
    content: string
    isFree: boolean
    price: number
    published: boolean
  }
}) {
  const router = useRouter()
  const [title, setTitle] = useState(template?.title ?? "")
  const [categoryId, setCategoryId] = useState<number | null>(template?.categoryId ?? null)
  const [description, setDescription] = useState(template?.description ?? "")
  const [fieldRows, setFieldRows] = useState<FieldRow[]>(() => toFieldRows(template?.fields ?? []))
  const [showFieldErrors, setShowFieldErrors] = useState(false)
  const [content, setContent] = useState(template?.content ?? "")
  const [isFree, setIsFree] = useState(template?.isFree ?? true)
  const [price, setPrice] = useState(template?.price ? String(template.price) : "")
  const [published, setPublished] = useState(template?.published ?? true)
  const [saving, setSaving] = useState(false)
  const hydrated = useHydrated()

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (categoryId === null) {
      toast.error("La catégorie est obligatoire")
      return
    }
    if (fieldRows.some((row) => fieldKeyError(row, fieldRows))) {
      setShowFieldErrors(true)
      toast.error("Corrigez les champs à remplir signalés en rouge")
      return
    }
    const priceValue = isFree ? 0 : Number(price)
    if (!isFree && (!Number.isInteger(priceValue) || priceValue < 1)) {
      toast.error("Le prix est obligatoire pour un modèle payant")
      return
    }
    setSaving(true)
    try {
      const result = await saveLegalTemplateAction({
        id: template?.id,
        title,
        categoryId,
        description,
        fields: toTemplateFields(fieldRows),
        content,
        isFree,
        price: priceValue,
        published,
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Modèle enregistré")
      router.push("/admin/modeles")
      router.refresh()
    } catch {
      toast.error("Une erreur est survenue")
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="tpl-title">Titre</Label>
          <Input id="tpl-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tpl-category">Catégorie</Label>
          <CategoryCombobox
            id="tpl-category"
            categories={categories}
            value={categoryId}
            onValueChange={setCategoryId}
            onCreate={(name) => createCategoryAction({ domain: "legal_template", name })}
            placeholder="Statuts, Contrats, Procès-verbaux…"
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="tpl-description">Description</Label>
        <Textarea id="tpl-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={1000} />
      </div>
      <section className="space-y-2" aria-labelledby="tpl-fields-title">
        <div className="flex items-center gap-1.5">
          <h2 id="tpl-fields-title" className="text-sm font-medium">
            Champs à remplir
          </h2>
          <HelpTooltip field="Champs à remplir">
            Informations demandées à l&apos;utilisateur avant de générer le document. La <strong>clé</strong> (lettres,
            chiffres, _) s&apos;écrit <code>{"{{clé}}"}</code> dans le texte ; le <strong>libellé</strong> est affiché
            au-dessus de la case ; l&apos;<strong>exemple</strong> apparaît en grisé dans la case.
          </HelpTooltip>
        </div>
        <TemplateFieldsTable rows={fieldRows} onChange={setFieldRows} showErrors={showFieldErrors} />
      </section>
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <Label htmlFor="tpl-content">Texte du modèle</Label>
          <HelpTooltip field="Texte du modèle">
            Texte du document généré. Insérez une valeur saisie avec <code>{"{{clé}}"}</code> (par exemple{" "}
            <code>{"{{companyName}}"}</code>) ; une clé absente du tableau des champs reste affichée telle quelle.{" "}
            <code>{"{{date}}"}</code> est remplacé par la date du jour.
          </HelpTooltip>
        </div>
        <Textarea
          id="tpl-content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={20}
          className="font-mono text-xs"
          required
        />
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={published} onCheckedChange={setPublished} /> Publié
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={isFree} onCheckedChange={setIsFree} /> Gratuit
        </label>
        {!isFree && (
          <p className="text-xs text-muted-foreground">Modèle réservé aux entreprises abonnées (téléchargement).</p>
        )}
      </div>
      {!isFree && (
        <div className="max-w-xs space-y-1.5">
          <Label htmlFor="tpl-price">Prix indicatif (XOF)</Label>
          <Input
            id="tpl-price"
            type="number"
            inputMode="numeric"
            min={1}
            max={10_000_000}
            step={1}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </div>
      )}
      <Button type="submit" disabled={saving || !hydrated}>
        {saving ? "Enregistrement…" : "Enregistrer le modèle"}
      </Button>
    </form>
  )
}
