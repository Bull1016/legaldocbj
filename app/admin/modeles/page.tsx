import Link from "next/link"
import { Plus } from "lucide-react"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { adminGetTemplates } from "@/lib/admin-queries"
import { getAdminPageUser } from "@/lib/authz"

export const dynamic = "force-dynamic"

export default async function AdminTemplatesPage() {
  await getAdminPageUser("/admin/modeles")
  const templates = await adminGetTemplates()
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl font-bold tracking-tight">Modèles d&apos;actes</h2>
          <p className="text-muted-foreground">Bibliothèque publiée sur /modeles-juridiques.</p>
        </div>
        <Link href="/admin/modeles/nouveau" className={buttonVariants({ size: "sm", className: "gap-1.5" })}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Nouveau modèle
        </Link>
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="pl-6">Titre</TableHead>
              <TableHead>Catégorie</TableHead>
              <TableHead>Accès</TableHead>
              <TableHead className="pr-6">État</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {templates.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="pl-6">
                  <Link href={`/admin/modeles/${t.id}`} className="font-medium hover:underline">
                    {t.title}
                  </Link>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{t.category}</TableCell>
                <TableCell className="text-sm">{t.isFree ? "Gratuit" : "Abonnés"}</TableCell>
                <TableCell className="pr-6 text-sm">{t.published ? "Publié" : "Brouillon"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}
