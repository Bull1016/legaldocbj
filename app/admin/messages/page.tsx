import { ConversationList } from "@/components/conversation-list"
import { getStaffPageUser } from "@/lib/authz"
import { listConversations } from "@/lib/messages"

export const dynamic = "force-dynamic"

export default async function AdminMessagesPage() {
  const me = await getStaffPageUser("/admin/messages")
  const conversations = await listConversations({ staff: me })
  const unread = conversations.filter((c) => c.unread > 0)
  const read = conversations.filter((c) => c.unread === 0)

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-3xl font-bold tracking-tight">Messages clients</h2>
        <p className="text-muted-foreground">
          Demandes sur lesquelles un client a écrit, les messages non lus d&apos;abord. Seul l&apos;agent assigné est
          prévenu par e-mail.
        </p>
      </div>
      <ConversationList
        conversations={[...unread, ...read]}
        hrefBase="/admin/demandes"
        showClient
        emptyText="Aucun message de client pour le moment."
      />
    </div>
  )
}
