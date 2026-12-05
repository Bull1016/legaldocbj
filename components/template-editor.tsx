"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { createCategoryAction } from "@/app/actions/categories"
import { saveLegalTemplateAction } from "@/app/actions/content"
import { CategoryCombobox, type CategoryOption } from "@/components/category-combobox"
import type { TemplateField } from "@/lib/db/schema"

/** Une ligne par champ : `cle | Libellé | exemple (facultatif)`. */
function parseFields(raw: string): TemplateField[] {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [key = "", label = "", placeholder = ""] = line.split("|").map((p) => p.trim())
      return { key, label: label || key, ...(placeholder ? { placeholder } : {}) }
    })
}

function serializeFields(fields: TemplateField[]) {
  return fields.map((f) => [f.key, f.label, f.placeholder].filter(Boolean).join(" | ")).join("\n")
}

export function TemplateEditor({
  template,
  categories,
}: {
  categories: CategoryOption[]
  template?: {
    id: number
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
  const [fieldsText, setFieldsText] = useState(serializeFields(template?.fields ?? []))
  const [content, setContent] = useState(template?.content ?? "")
  const [isFree, setIsFree] = useState(template?.isFree ?? true)
  const [price, setPrice] = useState(String(template?.price ?? 0))
  const [published, setPublished] = useState(template?.published ?? true)
  const [saving, setSaving] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (categoryId === null) {
      toast.error("La catégorie est obligatoire")
      return
    }
    setSaving(true)
    try {
      const result = await saveLegalTemplateAction({
        id: template?.id,
        title,
        categoryId,
        description,
        fields: parseFields(fieldsText),
        content,
        isFree,
        price: Number.parseInt(price, 10) || 0,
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
    <form onSubmit={onSubmit} className="max-w-3xl space-y-5">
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
      <div className="space-y-1.5">
        <Label htmlFor="tpl-fields">Champs à remplir</Label>
        <Textarea
          id="tpl-fields"
          value={fieldsText}
          onChange={(e) => setFieldsText(e.target.value)}
          rows={5}
          className="font-mono text-xs"
          placeholder={"companyName | Dénomination sociale | Ex : AFRIQUE TECH SARL\nmanagerName | Nom du gérant"}
        />
        <p className="text-xs text-muted-foreground">
          Une ligne par champ : <code>clé | libellé | exemple</code>. Dans le texte, écrivez <code>{"{{clé}}"}</code> ;{" "}
          <code>{"{{date}}"}</code> est remplacé par la date du jour.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="tpl-content">Texte du modèle</Label>
        <Textarea
          id="tpl-content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={16}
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
          <Input id="tpl-price" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
      )}
      <Button type="submit" disabled={saving}>
        {saving ? "Enregistrement…" : "Enregistrer le modèle"}
      </Button>
    </form>
  )
}
