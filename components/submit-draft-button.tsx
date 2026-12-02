"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { submitRequest } from "@/app/actions/requests"
import { toast } from "sonner"

export function SubmitDraftButton({ requestId, label = "Soumettre la demande" }: { requestId: number; label?: string }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function onClick() {
    setLoading(true)
    try {
      const result = await submitRequest(requestId)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      if (result.data.paymentUrl) {
        window.location.assign(result.data.paymentUrl)
        return
      }
      if (result.data.paymentError) {
        toast.error(`Le paiement n'a pas pu démarrer : ${result.data.paymentError}`)
        return
      }
      toast.success("Demande soumise avec succès")
      router.refresh()
    } catch {
      toast.error("Une erreur est survenue")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Button onClick={onClick} disabled={loading} size="sm">
      {loading ? "Patientez…" : label}
    </Button>
  )
}
