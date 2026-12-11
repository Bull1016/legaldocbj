import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { ArrowLeft } from "lucide-react"
import { Card } from "@/components/ui/card"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { LegalAdviceBadge } from "@/components/legal-advice-badge"
import { getMyLegalAdviceDetail } from "@/lib/queries"
import { getSessionUser } from "@/lib/session"
import { formatDate } from "@/lib/format"

export default async function MyLegalAdviceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard/conseils")
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()
  const advice = await getMyLegalAdviceDetail(publicId)
  if (!advice) notFound()

  return (
    <DashboardShell user={user} nav={clientNav} title="Conseil juridique">
      <Link
        href="/dashboard/conseils"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Mes questions
      </Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{advice.category}</p>
          <h2 className="font-serif text-2xl font-semibold">{advice.subject}</h2>
          <p className="text-sm text-muted-foreground">Envoyée le {formatDate(advice.createdAt)}</p>
        </div>
        <LegalAdviceBadge status={advice.status} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h3 className="mb-3 font-serif text-lg font-semibold">Votre question</h3>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{advice.description}</p>
        </Card>
        <Card className="p-6">
          <h3 className="mb-3 font-serif text-lg font-semibold">Réponse du juriste</h3>
          {advice.response ? (
            <>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{advice.response}</p>
              <p className="mt-4 text-xs text-muted-foreground">
                Répondu le {formatDate(advice.answeredAt)}. Cette réponse est une information juridique
                générale fondée sur les éléments fournis.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Votre question est en cours d&apos;étude. Vous serez prévenu par e-mail dès qu&apos;un juriste aura répondu.
            </p>
          )}
        </Card>
      </div>
    </DashboardShell>
  )
}
