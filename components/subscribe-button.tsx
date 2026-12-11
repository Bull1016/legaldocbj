"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createSubscriptionPaymentAction } from "@/app/actions/subscription"
import { useHydrated } from "@/lib/use-hydrated"

/** Bouton « Souscrire » d'une offre : démarre le paiement FedaPay de l'abonnement. */
export function SubscribeButton({
  planId,
  planName,
  highlight,
}: {
  planId: string
  planName: string
  highlight: boolean
}) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")

  async function handleSubscribe() {
    setLoading(true)
    setErrorMsg("")
    try {
      const res = await createSubscriptionPaymentAction(planId)
      if (!res.success && res.code === "unauthorized") {
        router.push("/sign-in?next=/abonnements")
        return
      }
      if (!res.success && res.code === "invalid_plan") {
        setErrorMsg("Cette offre n'est pas disponible au paiement en ligne.")
        return
      }
      if (!res.success) {
        setErrorMsg(res.error || "Impossible de démarrer le paiement de l'abonnement. Réessayez dans un instant.")
        return
      }
      // URL FedaPay absolue : navigation externe.
      window.location.assign(res.paymentUrl)
    } catch {
      setErrorMsg("Une erreur est survenue lors de la souscription. Réessayez dans un instant.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full space-y-2">
      <Button
        onClick={handleSubscribe}
        disabled={!hydrated || loading}
        variant={highlight ? "default" : "secondary"}
        className="w-full rounded-xl py-5 font-bold"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Redirection vers le paiement…
          </>
        ) : (
          `Souscrire au ${planName}`
        )}
      </Button>
      <p role="alert" className="text-center text-xs font-medium text-destructive empty:hidden">
        {errorMsg}
      </p>
    </div>
  )
}
