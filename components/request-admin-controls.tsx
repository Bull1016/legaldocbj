"use client"

import { useHydrated } from "@/lib/use-hydrated"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { adminAssignRequest, adminUpdateRequestStatus } from "@/app/actions/admin"
import { STAFF_STATUS_TRANSITIONS, STATUS_LABELS, isRequestStatus } from "@/lib/status"

const UNASSIGNED = "__none__"

type Assignee = {
  id: string
  name: string
  email: string
  role: string
}

export function RequestAdminControls({
  requestId,
  currentStatus,
  currentAssigneeId,
  assignees,
  deliverableCount = 0,
}: {
  requestId: string
  currentStatus: string
  currentAssigneeId: string | null
  assignees: Assignee[]
  /** Documents finaux non retirés : « Terminée » en exige au moins un. */
  deliverableCount?: number
}) {
  const router = useRouter()
  const [loadingAssign, setLoadingAssign] = useState(false)
  const [loadingStatus, setLoadingStatus] = useState(false)
  const hydrated = useHydrated()

  const [assigneeId, setAssigneeId] = useState<string>(currentAssigneeId ?? UNASSIGNED)
  const nextStatuses = isRequestStatus(currentStatus) ? STAFF_STATUS_TRANSITIONS[currentStatus] : []
  const [status, setStatus] = useState<string>(nextStatuses[0] ?? "")

  const assigneeItems = [
    { value: UNASSIGNED, label: "Non assigné" },
    ...assignees.map((a) => ({ value: a.id, label: `${a.name} (${a.role === "admin" ? "Admin" : "Agent"})` })),
  ]
  const statusItems = nextStatuses.map((s) => ({ value: s, label: STATUS_LABELS[s] }))
  const [message, setMessage] = useState<string>("")
  const [withoutDocument, setWithoutDocument] = useState(false)
  const completingWithoutDocument = status === "completed" && deliverableCount === 0

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault()
    setLoadingAssign(true)
    try {
      const targetId = assigneeId === UNASSIGNED ? null : assigneeId
      const result = await adminAssignRequest(requestId, targetId)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Assignation mise à jour")
      router.refresh()
    } catch {
      toast.error("Erreur lors de l'assignation")
    } finally {
      setLoadingAssign(false)
    }
  }

  async function handleStatus(e: React.FormEvent) {
    e.preventDefault()
    setLoadingStatus(true)
    try {
      const result = await adminUpdateRequestStatus(requestId, status, message, {
        withoutDocument: completingWithoutDocument && withoutDocument,
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Statut mis à jour avec succès")
      setMessage("")
      setWithoutDocument(false)
      router.refresh()
    } catch {
      toast.error("Erreur lors de la mise à jour du statut")
    } finally {
      setLoadingStatus(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Assignation */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="font-serif text-lg font-semibold mb-3">Assignation de l&apos;agent</h3>
        <form onSubmit={handleAssign} className="space-y-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="assignee-select">Agent en charge</Label>
            <Select items={assigneeItems} value={assigneeId} onValueChange={(v) => v && setAssigneeId(v)}>
              <SelectTrigger id="assignee-select" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assigneeItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" disabled={!hydrated || loadingAssign} className="w-full">
            {loadingAssign ? "Mise à jour..." : "Enregistrer l'assignation"}
          </Button>
        </form>
      </div>

      {/* Changement de statut */}
      <div className="rounded-xl border border-border bg-card p-5">
        <h3 className="font-serif text-lg font-semibold mb-3">Mise à jour du statut</h3>
        {nextStatuses.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Cette demande est {currentStatus === "draft" ? "un brouillon du client" : "clôturée"} : son statut ne peut plus être modifié.
          </p>
        ) : (
          <form onSubmit={handleStatus} className="space-y-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="status-select">Nouveau statut</Label>
              <Select items={statusItems} value={status} onValueChange={(v) => v && setStatus(v)}>
                <SelectTrigger id="status-select" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {completingWithoutDocument && (
              <div className="space-y-2 rounded-lg border border-warning/30 bg-warning/5 p-3">
                <p className="text-xs text-foreground">
                  Aucun document final n&apos;a été déposé. Déposez-le dans « Documents à livrer », ou
                  terminez sans document en indiquant le motif ci-dessous.
                </p>
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Switch checked={withoutDocument} onCheckedChange={setWithoutDocument} /> Terminée sans document
                </label>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="message-textarea">
                {completingWithoutDocument && withoutDocument
                  ? "Motif de la clôture sans document (obligatoire)"
                  : "Note / Message pour le client"}
              </Label>
              <Textarea
                id="message-textarea"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Ex: Vos documents sont conformes, nous procédons à la finalisation."
                rows={3}
              />
              <p className="text-xs text-muted-foreground">
                Ce message figurera dans l&apos;historique de la demande visible par le client.
              </p>
            </div>

            <Button
              type="submit"
              disabled={
                !hydrated ||
                loadingStatus ||
                !status ||
                (completingWithoutDocument && (!withoutDocument || message.trim().length < 5))
              }
              className="w-full"
            >
              {loadingStatus ? "Enregistrement..." : "Mettre à jour le statut"}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
