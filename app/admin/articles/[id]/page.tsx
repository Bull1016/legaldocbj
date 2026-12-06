import Link from "next/link"
import { notFound } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { ArrowLeft } from "lucide-react"
import { ArticleEditor } from "@/components/article-editor"
import { adminGetCategories, adminGetArticle } from "@/lib/admin-queries"
import { getAdminPageUser } from "@/lib/authz"

export const dynamic = "force-dynamic"

export default async function AdminArticleEditPage({ params }: { params: Promise<{ id: string }> }) {
  await getAdminPageUser("/admin/articles")
  const { id } = await params
  // Identifiant validé avant toute requête ; article et catégories sont ensuite lus en parallèle.
  const publicId = id === "nouveau" ? null : (parsePublicId(id) ?? notFound())
  const [found, categories] = await Promise.all([
    publicId ? adminGetArticle(publicId) : undefined,
    adminGetCategories("resource_article"),
  ])
  const article = publicId ? (found ?? notFound()) : undefined
  return (
    <div className="space-y-6">
      <Link href="/admin/articles" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Articles
      </Link>
      <h2 className="font-serif text-3xl font-bold tracking-tight">{article ? article.title : "Nouvel article"}</h2>
      <ArticleEditor
        // UUID public en `id` : c'est lui que reçoit l'action d'enregistrement.
        article={article && { ...article, id: article.publicId }}
        categories={categories}
      />
    </div>
  )
}
