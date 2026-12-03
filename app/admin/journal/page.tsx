import { ScrollText } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AuditFilters } from "@/components/audit-filters"
import { Pagination, parsePage } from "@/components/pagination"
import { PAGE_SIZE, adminGetAuditLogs } from "@/lib/admin-queries"
import { auditActionLabel } from "@/lib/audit-labels"
import { getAdminPageUser } from "@/lib/authz"
import { ROLE_LABELS, type Role } from "@/lib/roles"

export const dynamic = "force-dynamic"

function formatDetails(details: string | null) {
  if (!details) return "—"
  try {
    return JSON.stringify(JSON.parse(details))
  } catch {
    return details
  }
}

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; action?: string; q?: string }>
}) {
  await getAdminPageUser("/admin/journal")
  const params = await searchParams
  const page = parsePage(params.page)
  const action = params.action?.slice(0, 100) || undefined
  const search = params.q?.slice(0, 100) || undefined

  const { rows, total, actions } = await adminGetAuditLogs({
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
    action,
    search,
  })

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-3xl font-bold tracking-tight">Journal d&apos;audit</h2>
        <p className="text-muted-foreground">
          Historique des actions sensibles : rôles, statuts, assignations, démarches, paiements et accès aux pièces.
        </p>
      </div>

      <AuditFilters actions={actions} currentAction={action} currentSearch={search} />

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
            <ScrollText className="mb-3 h-12 w-12 text-muted-foreground/40" aria-hidden="true" />
            <p className="text-base font-medium">Aucune entrée</p>
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="pl-6">Date</TableHead>
                <TableHead>Auteur</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Cible</TableHead>
                <TableHead>Détails</TableHead>
                <TableHead className="pr-6">IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap pl-6 text-xs text-muted-foreground">
                    {row.createdAt.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "medium" })}
                  </TableCell>
                  <TableCell className="text-sm">
                    <span className="font-medium">{row.actorName ?? row.actorId}</span>
                    <span className="block text-xs text-muted-foreground">
                      {ROLE_LABELS[row.actorRole as Role] ?? row.actorRole}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm">{auditActionLabel(row.action)}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {row.entityType}
                    {row.entityId ? ` #${row.entityId}` : ""}
                  </TableCell>
                  <TableCell className="max-w-md">
                    <code className="block truncate text-xs text-muted-foreground" title={formatDetails(row.details)}>
                      {formatDetails(row.details)}
                    </code>
                  </TableCell>
                  <TableCell className="pr-6 text-xs text-muted-foreground">{row.ipAddress ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        basePath="/admin/journal"
        params={{ action, q: search }}
      />
    </div>
  )
}
