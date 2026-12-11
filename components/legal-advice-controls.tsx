"use client"

import { useHydrated } from "@/lib/use-hydrated"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { answerLegalAdviceAction, assignLegalAdviceAction, closeLegalAdviceAction } from "@/app/actions/legal-advice"
import type { ActionResult } from "@/lib/action-result"

const UNASSIGNED = "__none__"

export function LegalAdviceControls({
  adviceId,
  status,
  assignedAgentId,
  currentResponse,
  assignees,
}: {
  adviceId: string
  status: string
  assignedAgentId: string | null
  currentResponse: string | null
  assignees: { id: string; name: string; role: string }[]
}) {
  const router = useRouter()
  const [agentId, setAgentId] = useState(assignedAgentId ?? UNASSIGNED)
  const [response, setResponse] = useState(currentResponse ?? "")
  const hydrated = useHydrated()
  const [loading, setLoading] = useState<string | null>(null)
  const closed = status === "closed"
  const items = [
    { value: UNASSIGNED, label: "Non assignée" },
    ...assignees.map((a) => ({ value: a.id, label: `${a.name} (${a.role === "admin" ? "Admin" : "Agent"})` })),
  ]

  async function run(key: string, action: () => Promise<ActionResult>, success: string) {
    setLoading(key)
    try {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(success)
      router.refresh()
    } catch {
      toast.error("Une erreur est survenue")
    } finally {
      setLoading(null)
    }
  }

  if (closed) {
    return <p className="text-sm text-muted-foreground">Cette question est clôturée.</p>
  }

  return (
    <div className="space-y-6">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          run("assign", () => assignLegalAdviceAction(adviceId, agentId === UNASSIGNED ? null : agentId), "Assignation enregistrée")
        }}
      >
        <Label htmlFor="advice-agent">Juriste en charge</Label>
        <Select items={items} value={agentId} onValueChange={(v) => v && setAgentId(v)}>
          <SelectTrigger id="advice-agent" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" variant="outline" className="w-full" disabled={!hydrated || loading !== null}>
          {loading === "assign" ? "Enregistrement…" : "Enregistrer l'assignation"}
        </Button>
      </form>

      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          run("answer", () => answerLegalAdviceAction(adviceId, response), "Réponse envoyée au client")
        }}
      >
        <Label htmlFor="advice-response">{currentResponse ? "Modifier la réponse" : "Réponse au client"}</Label>
        <Textarea
          id="advice-response"
          value={response}
          onChange={(e) => setResponse(e.target.value)}
          rows={10}
          maxLength={10000}
          required
          placeholder="Rédigez une réponse claire, en citant les textes applicables."
        />
        <p className="text-xs text-muted-foreground">Le client est prévenu par e-mail.</p>
        <Button type="submit" className="w-full" disabled={!hydrated || loading !== null || !response.trim()}>
          {loading === "answer" ? "Envoi…" : "Envoyer la réponse"}
        </Button>
      </form>

      <Button
        type="button"
        variant="ghost"
        className="w-full"
        disabled={loading !== null}
        onClick={() => run("close", () => closeLegalAdviceAction(adviceId), "Question clôturée")}
      >
        Clôturer la question
      </Button>
    </div>
  )
}
