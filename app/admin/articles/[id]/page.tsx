import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { ArticleEditor } from "@/components/article-editor"
import { adminGetCategories, adminGetArticle } from "@/lib/admin-queries"
import { getAdminPageUser } from "@/lib/authz"

export const dynamic = "force-dynamic"

export default async function AdminArticleEditPage({ params }: { params: Promise<{ id: string }> }) {
  await getAdminPageUser("/admin/articles")
  const { id } = await params
  const categoriesPromise = adminGetCategories("resource_article") // en parallèle de la lecture du contenu
  let article = undefined
  if (id !== "nouveau") {
    const articleId = Number(id)
    if (!Number.isInteger(articleId)) notFound()
    article = (await adminGetArticle(articleId)) ?? notFound()
  }
  const categories = await categoriesPromise
  return (
    <div className="space-y-6">
      <Link href="/admin/articles" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Articles
      </Link>
      <h2 className="font-serif text-3xl font-bold tracking-tight">{article ? article.title : "Nouvel article"}</h2>
      <ArticleEditor article={article} categories={categories} />
    </div>
  )
}
