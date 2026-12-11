import { redirect } from "next/navigation"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { ConversationList } from "@/components/conversation-list"
import { listConversations } from "@/lib/messages"
import { getSessionUser } from "@/lib/session"

export default async function MyMessagesPage() {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard/messages")
  const conversations = await listConversations({ clientId: user.id })

  return (
    <DashboardShell user={user} nav={clientNav} title="Messages">
      <p className="mb-4 text-sm text-muted-foreground">
        Vos échanges avec nos agents, par demande. Pour écrire au sujet d&apos;une demande, ouvrez-la depuis votre
        tableau de bord.
      </p>
      <ConversationList
        conversations={conversations}
        hrefBase="/dashboard/demandes"
        emptyText="Aucun message pour le moment. Vous pouvez écrire à nos agents depuis la page d'une demande soumise."
      />
    </DashboardShell>
  )
}
