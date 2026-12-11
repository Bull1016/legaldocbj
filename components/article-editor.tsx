"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import { Skeleton } from "@/components/ui/skeleton"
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
import { HelpTooltip } from "@/components/help-tooltip"
import { useHydrated } from "@/lib/use-hydrated"

// Tiptap est lourd et ne sert qu'au back-office : chargé seulement à l'ouverture de l'éditeur.
const MarkdownEditor = dynamic(() => import("@/components/markdown-editor").then((m) => m.MarkdownEditor), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full" />,
})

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
    id: string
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
  const [contentError, setContentError] = useState(false)
  const [saving, setSaving] = useState(false)
  const hydrated = useHydrated()

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (categoryId === null) {
      toast.error("La catégorie est obligatoire")
      return
    }
    if (!content.trim()) {
      setContentError(true)
      toast.error("Le contenu est obligatoire")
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
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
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
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Label htmlFor="art-slug">Adresse (slug)</Label>
            <HelpTooltip field="Adresse (slug)">
              Fin de l&apos;adresse de l&apos;article : /ressources/<strong>{slug || "mon-article"}</strong>. Lettres
              minuscules, chiffres et tirets. La modifier casse les liens déjà partagés.
            </HelpTooltip>
          </div>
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
        {/* Pas de htmlFor : la zone d'édition n'est pas un champ natif ; elle est reliée par aria-labelledby. */}
        <Label id="art-content-label">Contenu</Label>
        <MarkdownEditor
          id="art-content"
          labelledBy="art-content-label"
          value={content}
          onChange={(markdown) => {
            setContent(markdown)
            if (markdown.trim()) setContentError(false)
          }}
          invalid={contentError}
          placeholder="Rédigez l'article : utilisez la barre d'outils pour les titres, listes et liens."
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={published} onCheckedChange={setPublished} /> Publié
      </label>
      <Button type="submit" disabled={saving || !hydrated}>
        {saving ? "Enregistrement…" : "Enregistrer l'article"}
      </Button>
    </form>
  )
}
