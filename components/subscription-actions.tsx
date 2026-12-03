"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  cancelSubscriptionAction,
  createSubscriptionPaymentAction,
  resumeSubscriptionAction,
} from "@/app/actions/subscription"

export function SubscriptionActions({
  subscriptionId,
  planId,
  status,
  canceled,
}: {
  subscriptionId: number
  planId: string
  status: string
  canceled: boolean
}) {
  const router = useRouter()
  const [loading, setLoading] = useState<string | null>(null)

  async function pay() {
    setLoading("pay")
    try {
      const res = await createSubscriptionPaymentAction(planId)
      if (!res.success) {
        toast.error("error" in res && res.error ? res.error : "Paiement impossible")
        return
      }
      window.location.assign(res.paymentUrl)
    } catch {
      toast.error("Une erreur est survenue")
    } finally {
      setLoading(null)
    }
  }

  async function toggleCancel() {
    setLoading("cancel")
    try {
      const res = canceled ? await resumeSubscriptionAction(subscriptionId) : await cancelSubscriptionAction(subscriptionId)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success(canceled ? "Résiliation annulée" : "Abonnement résilié à l'échéance")
      router.refresh()
    } catch {
      toast.error("Une erreur est survenue")
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={pay} disabled={loading !== null}>
        {loading === "pay" ? "Redirection…" : status === "pending" ? "Payer et activer" : "Renouveler (30 jours)"}
      </Button>
      {status === "active" && (
        <Button variant="outline" onClick={toggleCancel} disabled={loading !== null}>
          {canceled ? "Annuler la résiliation" : "Résilier à l'échéance"}
        </Button>
      )}
    </div>
  )
}
