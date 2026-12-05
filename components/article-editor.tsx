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
import { saveResourceArticleAction } from "@/app/actions/content"
import { CategoryCombobox, type CategoryOption } from "@/components/category-combobox"

function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 150)
}

export function ArticleEditor({
  article,
  categories,
}: {
  categories: CategoryOption[]
  article?: {
    id: number
    title: string
    slug: string
    categoryId: number | null
    summary: string | null
    content: string
    published: boolean
  }
}) {
  const router = useRouter()
  const [title, setTitle] = useState(article?.title ?? "")
  const [slug, setSlug] = useState(article?.slug ?? "")
  const [categoryId, setCategoryId] = useState<number | null>(article?.categoryId ?? null)
  const [summary, setSummary] = useState(article?.summary ?? "")
  const [content, setContent] = useState(article?.content ?? "")
  const [published, setPublished] = useState(article?.published ?? false)
  const [saving, setSaving] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (categoryId === null) {
      toast.error("La catégorie est obligatoire")
      return
    }
    setSaving(true)
    try {
      const result = await saveResourceArticleAction({
        id: article?.id,
        title,
        slug,
        categoryId,
        summary,
        content,
        published,
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Article enregistré")
      router.push("/admin/articles")
      router.refresh()
    } catch {
      toast.error("Une erreur est survenue")
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-3xl space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="art-title">Titre</Label>
        <Input
          id="art-title"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            if (!article) setSlug(slugify(e.target.value))
          }}
          required
          maxLength={200}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="art-slug">Adresse (slug)</Label>
          <Input id="art-slug" value={slug} onChange={(e) => setSlug(e.target.value)} required maxLength={150} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="art-category">Catégorie</Label>
          <CategoryCombobox
            id="art-category"
            categories={categories}
            value={categoryId}
            onValueChange={setCategoryId}
            onCreate={(name) => createCategoryAction({ domain: "resource_article", name })}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="art-summary">Résumé</Label>
        <Textarea id="art-summary" value={summary} onChange={(e) => setSummary(e.target.value)} rows={2} maxLength={500} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="art-content">Contenu (Markdown)</Label>
        <Textarea
          id="art-content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={20}
          className="font-mono text-xs"
          required
          placeholder={"## Titre de section\n\nParagraphe, **gras**, listes avec - …"}
        />
        <p className="text-xs text-muted-foreground">Le HTML n&apos;est pas interprété : utilisez la syntaxe Markdown.</p>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={published} onCheckedChange={setPublished} /> Publié
      </label>
      <Button type="submit" disabled={saving}>
        {saving ? "Enregistrement…" : "Enregistrer l'article"}
      </Button>
    </form>
  )
}
