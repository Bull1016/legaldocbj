import type { Metadata } from "next"
import Link from "next/link"
import { and, desc, eq, isNull } from "drizzle-orm"
import { ArrowRight, BookOpen, Calendar, Tag } from "lucide-react"
import { db } from "@/lib/db"
import { resourceArticle } from "@/lib/db/schema"
import { SiteHeader } from "@/components/site-header"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDate } from "@/lib/format"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Guides et ressources juridiques",
  description: "Guides pratiques sur la création, la gestion et la fiscalité des entreprises au Bénin (droit OHADA).",
  alternates: { canonical: "/ressources" },
}

export default async function RessourcesPage() {
  const articles = await db
    .select({
      id: resourceArticle.id,
      title: resourceArticle.title,
      slug: resourceArticle.slug,
      category: resourceArticle.category,
      summary: resourceArticle.summary,
      createdAt: resourceArticle.createdAt,
    })
    .from(resourceArticle)
    .where(
      and(eq(resourceArticle.published, true), eq(resourceArticle.country, "BJ"), isNull(resourceArticle.archivedAt))
    )
    .orderBy(desc(resourceArticle.createdAt))

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main id="contenu" className="container mx-auto max-w-5xl flex-1 px-4 py-12">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <BookOpen className="h-4 w-4" aria-hidden="true" /> Centre de ressources &amp; guides juridiques
          </div>
          <h1 className="text-3xl font-extrabold">Actualités &amp; guides juridiques au Bénin</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Fiches pratiques, conseils fiscaux et décryptages de la réglementation OHADA pour gérer votre entreprise
            sereinement.
          </p>
        </div>

        {articles.length === 0 ? (
          <p className="text-center text-muted-foreground">Les premiers guides arrivent bientôt.</p>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {articles.map((art) => (
              <Card key={art.id} className="flex flex-col justify-between transition-shadow hover:shadow-md">
                <CardHeader className="p-5">
                  <span className="mb-2 flex w-fit items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                    <Tag className="h-3 w-3" aria-hidden="true" /> {art.category}
                  </span>
                  <CardTitle className="line-clamp-2 text-base font-bold leading-snug">{art.title}</CardTitle>
                  <CardDescription className="mt-2 line-clamp-3 text-xs leading-relaxed">{art.summary}</CardDescription>
                </CardHeader>
                <CardContent className="mt-4 flex items-center justify-between border-t border-border px-5 pb-5 pt-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" /> {formatDate(art.createdAt)}
                  </span>
                  <Link href={`/ressources/${art.slug}`} className="flex items-center gap-1 font-bold text-primary hover:underline">
                    Lire la suite <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
