import Link from "next/link"
import { Plus } from "lucide-react"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ArticlePublishedSwitch, ArticleRowActions } from "@/components/article-row-controls"
import { adminGetArticles } from "@/lib/admin-queries"
import { getAdminPageUser } from "@/lib/authz"
import { formatDate } from "@/lib/format"

export const dynamic = "force-dynamic"

export default async function AdminArticlesPage() {
  await getAdminPageUser("/admin/articles")
  const articles = await adminGetArticles()
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl font-bold tracking-tight">Articles &amp; guides</h2>
          <p className="text-muted-foreground">Centre de ressources publié sur /ressources.</p>
        </div>
        <Link href="/admin/articles/nouveau" className={buttonVariants({ size: "sm", className: "gap-1.5" })}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Nouvel article
        </Link>
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="pl-6">Titre</TableHead>
              <TableHead>Catégorie</TableHead>
              <TableHead>Modifié le</TableHead>
              <TableHead>État</TableHead>
              <TableHead className="w-16 pr-6 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {articles.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                  Aucun article pour le moment.
                </TableCell>
              </TableRow>
            )}
            {articles.map((a) => {
              // Seuls ces champs vont aux composants client.
              const row = { id: a.id, title: a.title, published: a.published }
              return (
                <TableRow key={a.id}>
                  <TableCell className="pl-6">
                    <Link href={`/admin/articles/${a.id}`} className="font-medium hover:underline">
                      {a.title}
                    </Link>
                    <span className="block text-xs text-muted-foreground">/ressources/{a.slug}</span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{a.category}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{formatDate(a.updatedAt)}</TableCell>
                  <TableCell>
                    <ArticlePublishedSwitch article={row} />
                  </TableCell>
                  <TableCell className="pr-6 text-right">
                    <ArticleRowActions article={row} />
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}
