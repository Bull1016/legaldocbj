import Link from "next/link"
import { redirect } from "next/navigation"
import { MessagesSquare, Plus } from "lucide-react"
import { Card } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { LegalAdviceBadge } from "@/components/legal-advice-badge"
import { getMyLegalAdvice } from "@/lib/queries"
import { getSessionUser } from "@/lib/session"
import { formatDate } from "@/lib/format"

export default async function MyLegalAdvicePage() {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard/conseils")
  const questions = await getMyLegalAdvice()

  return (
    <DashboardShell
      user={user}
      nav={clientNav}
      title="Conseils juridiques"
      action={
        <Link href="/conseil-juridique" className={buttonVariants({ size: "sm" })}>
          <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Poser une question
        </Link>
      }
    >
      {questions.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-12 text-center">
          <MessagesSquare className="h-10 w-10 text-muted-foreground/50" aria-hidden="true" />
          <p className="text-muted-foreground">Vous n&apos;avez pas encore posé de question à nos juristes.</p>
        </Card>
      ) : (
        <Card className="divide-y divide-border p-0">
          {questions.map((q) => (
            <Link
              key={q.id}
              href={`/dashboard/conseils/${q.id}`}
              className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-accent/40"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{q.subject}</p>
                <p className="text-xs text-muted-foreground">
                  {q.category} · {formatDate(q.createdAt)}
                </p>
              </div>
              <LegalAdviceBadge status={q.status} />
            </Link>
          ))}
        </Card>
      )}
    </DashboardShell>
  )
}
