"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Check, CheckCheck, Loader2, MessageSquare, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { markMessagesReadAction, sendRequestMessageAction } from "@/app/actions/messages"
import { useHydrated } from "@/lib/use-hydrated"
import { cn } from "@/lib/utils"

export type RequestMessageItem = {
  id: string
  body: string
  fromStaff: boolean
  authorName: string
  createdAt: Date
  readByOtherSide: boolean
}

const MAX_LENGTH = 5000

/**
 * Fil de discussion d'une demande (espace client et back-office). Texte brut uniquement.
 * À l'ouverture, les messages non lus de l'autre partie sont marqués comme lus.
 */
export function RequestMessages({
  requestId,
  viewer,
  messages,
  canSend,
  closedReason,
}: {
  /** UUID public de la demande. */
  requestId: string
  viewer: "client" | "staff"
  messages: RequestMessageItem[]
  canSend: boolean
  /** Explication affichée quand l'envoi est fermé. */
  closedReason?: string
}) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [body, setBody] = useState("")
  const [sending, setSending] = useState(false)
  const endRef = useRef<HTMLLIElement>(null)

  const isMine = (m: RequestMessageItem) => (viewer === "staff" ? m.fromStaff : !m.fromStaff)
  const hasUnread = messages.some((m) => !isMine(m) && !m.readByOtherSide)

  useEffect(() => {
    if (!hasUnread) return
    let cancelled = false
    markMessagesReadAction(requestId)
      .then((result) => {
        // Met à jour le compteur de non-lus de la navigation.
        if (!cancelled && result.ok && result.data.updated > 0) router.refresh()
      })
      .catch(() => {
        // Sans réseau, les messages restent non lus : ils le seront à la prochaine ouverture.
      })
    return () => {
      cancelled = true
    }
  }, [hasUnread, requestId, router])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" })
  }, [messages.length])

  async function send(event: React.FormEvent) {
    event.preventDefault()
    if (!body.trim()) return
    setSending(true)
    let result: Awaited<ReturnType<typeof sendRequestMessageAction>>
    try {
      result = await sendRequestMessageAction({ requestId, body })
    } catch {
      // Coupure réseau : la saisie est conservée pour pouvoir réessayer.
      toast.error("Connexion perdue : le message n'a pas été envoyé. Réessayez.")
      return
    } finally {
      setSending(false)
    }
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setBody("")
    toast.success("Message envoyé")
    router.refresh()
  }

  return (
    <Card className="p-6" aria-labelledby="messages-title">
      <h3 id="messages-title" className="flex items-center gap-2 font-serif text-lg font-semibold">
        <MessageSquare className="h-5 w-5 text-primary" aria-hidden="true" /> Messages
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {viewer === "client"
          ? "Échangez avec l'agent qui traite votre demande. Les pièces se déposent depuis la demande, pas dans la messagerie."
          : "Échanges avec le client sur cette demande. Le client est prévenu par e-mail (au plus un e-mail toutes les 30 minutes)."}
      </p>
      <Separator className="my-4" />

      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun message pour le moment.</p>
      ) : (
        <ol className="max-h-[28rem] space-y-3 overflow-y-auto pr-1" aria-label="Fil de discussion">
          {messages.map((m) => {
            const mine = isMine(m)
            return (
              <li key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] rounded-lg border px-3 py-2",
                    mine ? "border-primary/20 bg-primary/10" : "border-border bg-muted/50"
                  )}
                >
                  <p className="text-xs font-medium text-muted-foreground">
                    {mine ? "Vous" : m.fromStaff ? `${m.authorName} · LegalDoc BJ` : m.authorName}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{m.body}</p>
                  <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
                    <time dateTime={new Date(m.createdAt).toISOString()}>
                      {new Date(m.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                    </time>
                    {mine &&
                      (m.readByOtherSide ? (
                        <CheckCheck className="h-3.5 w-3.5 text-primary" aria-label="Lu" />
                      ) : (
                        <Check className="h-3.5 w-3.5" aria-label="Envoyé" />
                      ))}
                  </p>
                </div>
              </li>
            )
          })}
          <li ref={endRef} aria-hidden="true" />
        </ol>
      )}

      {canSend ? (
        <form onSubmit={send} className="mt-4 space-y-2">
          <Label htmlFor="message-body">Votre message</Label>
          <Textarea
            id="message-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={MAX_LENGTH}
            rows={3}
            placeholder={viewer === "client" ? "Posez votre question à nos agents…" : "Répondre au client…"}
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              {body.length} / {MAX_LENGTH}
            </span>
            <Button type="submit" size="sm" disabled={!hydrated || sending || !body.trim()}>
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              Envoyer
            </Button>
          </div>
        </form>
      ) : (
        closedReason && <p className="mt-4 text-sm text-muted-foreground">{closedReason}</p>
      )}
    </Card>
  )
}
