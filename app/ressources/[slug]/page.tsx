import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { and, eq, isNull } from "drizzle-orm"
import { ArrowLeft, Calendar, Tag } from "lucide-react"
import { db } from "@/lib/db"
import { resourceArticle } from "@/lib/db/schema"
import { SiteHeader } from "@/components/site-header"
import { Markdown } from "@/components/markdown"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export const dynamic = "force-dynamic"

async function getArticle(slug: string) {
  const [article] = await db
    .select()
    .from(resourceArticle)
    .where(
      and(
        eq(resourceArticle.slug, slug),
        eq(resourceArticle.published, true),
        eq(resourceArticle.country, "BJ"),
        isNull(resourceArticle.archivedAt)
      )
    )
    .limit(1)
  return article ?? null
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const article = await getArticle((await params).slug)
  return article ? { title: `${article.title} — LegalDoc BJ`, description: article.summary ?? undefined } : {}
}

export default async function ResourceArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const article = await getArticle((await params).slug)
  if (!article) notFound()

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="container mx-auto max-w-4xl flex-1 px-4 py-12">
        <Link
          href="/ressources"
          className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour aux ressources
        </Link>

        <Card className="overflow-hidden">
          <CardHeader className="bg-sidebar p-8 text-sidebar-foreground">
            <div className="mb-3 flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1 rounded-full border border-sidebar-border px-3 py-1 font-bold">
                <Tag className="h-3.5 w-3.5" aria-hidden="true" /> {article.category}
              </span>
              <span className="flex items-center gap-1 text-sidebar-foreground/70">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" /> {article.createdAt.toLocaleDateString("fr-FR")}
              </span>
            </div>
            <CardTitle className="text-2xl font-extrabold leading-tight md:text-3xl">{article.title}</CardTitle>
          </CardHeader>
          <CardContent className="p-8">
            <Markdown>{article.content}</Markdown>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
