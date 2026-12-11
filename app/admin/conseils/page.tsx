import Link from "next/link"
import { MessagesSquare } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { LegalAdviceBadge } from "@/components/legal-advice-badge"
import { PriorityBadge } from "@/components/priority-badge"
import { Pagination, parsePage } from "@/components/pagination"
import { PAGE_SIZE, staffGetLegalAdvice } from "@/lib/admin-queries"
import { getStaffPageUser } from "@/lib/authz"
import { LEGAL_ADVICE_STATUSES, LEGAL_ADVICE_STATUS_LABELS, type LegalAdviceStatus } from "@/lib/legal-advice"
import { cn } from "@/lib/utils"
import { formatDate } from "@/lib/format"

export const dynamic = "force-dynamic"

export default async function AdminLegalAdvicePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; statut?: string }>
}) {
  await getStaffPageUser("/admin/conseils")
  const params = await searchParams
  const page = parsePage(params.page)
  const status = LEGAL_ADVICE_STATUSES.includes(params.statut as LegalAdviceStatus) ? params.statut : undefined
  const { rows, total } = await staffGetLegalAdvice({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE, status })

  const filters = [{ value: undefined, label: "Toutes" }, ...LEGAL_ADVICE_STATUSES.map((s) => ({ value: s, label: LEGAL_ADVICE_STATUS_LABELS[s] }))]

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-3xl font-bold tracking-tight">Conseils juridiques</h2>
        <p className="text-muted-foreground">Questions posées par les clients et réponses des juristes.</p>
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Filtrer par statut">
        {filters.map((f) => (
          <Link
            key={f.label}
            href={f.value ? `/admin/conseils?statut=${f.value}` : "/admin/conseils"}
            aria-current={status === f.value ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-sm",
              status === f.value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
            <MessagesSquare className="mb-3 h-12 w-12 text-muted-foreground/40" aria-hidden="true" />
            <p className="text-base font-medium">Aucune question</p>
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="pl-6">Sujet</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Juriste</TableHead>
                <TableHead>Reçue le</TableHead>
                <TableHead className="pr-6">Statut</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="pl-6">
                    <Link href={`/admin/conseils/${row.id}`} className="font-medium hover:underline">
                      {row.subject}
                    </Link>
                    <span className="block text-xs text-muted-foreground">{row.category}</span>
                    {row.priority && <PriorityBadge className="mt-1" />}
                  </TableCell>
                  <TableCell className="text-sm">{row.clientName ?? "—"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{row.agentName ?? "—"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{formatDate(row.createdAt)}</TableCell>
                  <TableCell className="pr-6">
                    <LegalAdviceBadge status={row.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/admin/conseils" params={{ statut: status }} />
    </div>
  )
}
