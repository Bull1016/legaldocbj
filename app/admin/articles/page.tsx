import Link from "next/link"
import { Plus } from "lucide-react"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { adminGetArticles } from "@/lib/admin-queries"
import { getAdminPageUser } from "@/lib/authz"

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
              <TableHead className="pr-6">État</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {articles.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="pl-6">
                  <Link href={`/admin/articles/${a.id}`} className="font-medium hover:underline">
                    {a.title}
                  </Link>
                  <span className="block text-xs text-muted-foreground">/ressources/{a.slug}</span>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{a.category}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{a.updatedAt.toLocaleDateString("fr-FR")}</TableCell>
                <TableCell className="pr-6 text-sm">{a.published ? "Publié" : "Brouillon"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}
