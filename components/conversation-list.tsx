import Link from "next/link"
import { MessageSquare } from "lucide-react"
import { Card } from "@/components/ui/card"
import { StatusBadge } from "@/components/status-badge"
import { cn } from "@/lib/utils"

export type ConversationItem = {
  /** UUID public de la demande. */
  id: string
  reference: string
  documentTypeName: string
  status: string
  clientName: string | null
  lastMessageAt: Date
  messageCount: number
  unread: number
}

/** Liste des demandes ayant des messages, les non-lus mis en avant. */
export function ConversationList({
  conversations,
  hrefBase,
  showClient = false,
  emptyText,
}: {
  conversations: ConversationItem[]
  hrefBase: "/dashboard/demandes" | "/admin/demandes"
  showClient?: boolean
  emptyText: string
}) {
  if (conversations.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 p-12 text-center">
        <MessageSquare className="h-10 w-10 text-muted-foreground/50" aria-hidden="true" />
        <p className="text-muted-foreground">{emptyText}</p>
      </Card>
    )
  }
  return (
    <Card className="divide-y divide-border p-0">
      {conversations.map((c) => (
        <Link
          key={c.id}
          href={`${hrefBase}/${c.id}#messages-title`}
          className={cn(
            "flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-accent/40",
            c.unread > 0 && "bg-primary/5"
          )}
        >
          <div className="min-w-0">
            <p className={cn("truncate", c.unread > 0 ? "font-semibold" : "font-medium")}>
              {c.documentTypeName}
              {showClient && c.clientName ? ` — ${c.clientName}` : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              Réf. {c.reference} · {c.messageCount} message{c.messageCount > 1 ? "s" : ""} · dernier le{" "}
              {c.lastMessageAt.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {c.unread > 0 && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                {c.unread} non lu{c.unread > 1 ? "s" : ""}
              </span>
            )}
            <StatusBadge status={c.status} />
          </div>
        </Link>
      ))}
    </Card>
  )
}
