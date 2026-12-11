import Link from "next/link"
import { FolderOpen, Eye, User, Calendar, Tag, Receipt } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table"
import { PAGE_SIZE, adminCountRequests, adminGetRequests } from "@/lib/admin-queries"
import { Pagination, parsePage } from "@/components/pagination"
import { getStaffPageUser } from "@/lib/authz"
import { StatusBadge } from "@/components/status-badge"
import { PriorityBadge } from "@/components/priority-badge"

export const dynamic = "force-dynamic"

export default async function AdminRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  await getStaffPageUser("/admin/demandes")
  const page = parsePage((await searchParams).page)
  const [requests, total] = await Promise.all([
    adminGetRequests({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    adminCountRequests(),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-3xl font-bold tracking-tight">Gestion des demandes</h2>
        <p className="text-muted-foreground">
          Consultez et traitez l&apos;ensemble des demandes soumises par les utilisateurs.
        </p>
      </div>

      <Card className="overflow-hidden">
        {requests.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
            <FolderOpen className="h-12 w-12 mb-3 text-muted-foreground/40" />
            <p className="text-base font-medium">Aucune demande trouvée</p>
            <p className="text-sm text-muted-foreground mt-1">
              Les demandes soumises par les clients apparaîtront ici.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="pl-6 font-semibold text-foreground">Référence</TableHead>
                <TableHead className="font-semibold text-foreground">Démarche</TableHead>
                <TableHead className="font-semibold text-foreground">Client</TableHead>
                <TableHead className="font-semibold text-foreground">Date de création</TableHead>
                <TableHead className="font-semibold text-foreground">Statut</TableHead>
                <TableHead className="font-semibold text-foreground">Reçu</TableHead>
                <TableHead className="pr-6 text-right font-semibold text-foreground">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.map((req) => (
                <TableRow key={req.id} className="hover:bg-muted/40">
                  <TableCell className="pl-6 font-mono text-xs font-semibold text-muted-foreground">
                    <div className="flex flex-col items-start gap-1">
                      {req.reference}
                      {req.priority && <PriorityBadge className="font-sans" />}
                    </div>
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    {req.documentTypeName || "Démarche inconnue"}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-foreground">{req.clientName}</span>
                      <span className="text-xs text-muted-foreground">{req.clientEmail}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {new Date(req.createdAt).toLocaleDateString("fr-FR")} à{" "}
                    {new Date(req.createdAt).toLocaleTimeString("fr-FR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={req.status} />
                  </TableCell>
                  <TableCell>
                    {req.invoiceId ? (
                      <a
                        href={`/api/invoices/${req.invoiceId}`}
                        className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2"
                      >
                        <Receipt className="h-3.5 w-3.5" aria-hidden="true" /> PDF
                        <span className="sr-only"> du reçu de la demande {req.reference}</span>
                      </a>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="pr-6 text-right">
                    <Button size="sm" variant="outline" className="gap-1.5 h-8" nativeButton={false} render={<Link href={`/admin/demandes/${req.id}`} />}>
                      <Eye className="h-3.5 w-3.5" /> Gérer
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/admin/demandes" />
    </div>
  )
}
