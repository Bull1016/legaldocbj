import Link from "next/link"
import { notFound } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { ArrowLeft } from "lucide-react"
import { Card } from "@/components/ui/card"
import { LegalAdviceBadge } from "@/components/legal-advice-badge"
import { LegalAdviceControls } from "@/components/legal-advice-controls"
import { staffGetLegalAdviceDetail } from "@/lib/admin-queries"
import { getStaffPageUser } from "@/lib/authz"
import { formatDateTime } from "@/lib/format"

export const dynamic = "force-dynamic"

export default async function AdminLegalAdviceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await getStaffPageUser("/admin/conseils")
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  const detail = await staffGetLegalAdviceDetail(publicId)
  if (!detail) notFound()
  const { advice, client, assignees, answeredByName } = detail

  return (
    <div className="space-y-6">
      <Link
        href="/admin/conseils"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour aux questions
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{advice.category}</p>
          <h2 className="font-serif text-2xl font-semibold">{advice.subject}</h2>
          <p className="text-sm text-muted-foreground">
            {client?.name ?? "Client"} · {client?.email} · {formatDateTime(advice.createdAt)}
          </p>
        </div>
        <LegalAdviceBadge status={advice.status} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-6">
            <h3 className="mb-3 font-serif text-lg font-semibold">Question</h3>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{advice.description}</p>
          </Card>
          {advice.response && (
            <Card className="p-6">
              <h3 className="mb-1 font-serif text-lg font-semibold">Réponse envoyée</h3>
              <p className="mb-3 text-xs text-muted-foreground">
                {answeredByName ?? "Juriste"} · {formatDateTime(advice.answeredAt)}
              </p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{advice.response}</p>
            </Card>
          )}
        </div>
        <Card className="h-fit p-6">
          <LegalAdviceControls
            adviceId={advice.publicId}
            status={advice.status}
            assignedAgentId={advice.assignedAgentId}
            currentResponse={advice.response}
            assignees={assignees}
          />
        </Card>
      </div>
    </div>
  )
}
