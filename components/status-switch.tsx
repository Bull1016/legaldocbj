"use client"

import { useOptimistic, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Switch } from "@/components/ui/switch"
import type { ActionResult } from "@/lib/action-result"

/**
 * Interrupteur de statut pour une ligne de tableau (actif/inactif, publié/brouillon…).
 * Le clic n'applique rien : il ouvre une confirmation. Une fois confirmé, `onConfirm` appelle
 * l'action serveur ; l'interrupteur bascule immédiatement (optimiste) puis la page est rafraîchie.
 * En cas d'erreur, un toast s'affiche, la boîte reste ouverte et l'interrupteur ne bouge pas.
 *
 * `extra` ajoute des champs à la confirmation (ex. le prix lors d'un passage en payant) ;
 * leur validation se fait dans `onConfirm`, qui renvoie alors `{ ok: false, error }`.
 */
export function StatusSwitch({
  checked,
  label,
  onLabel,
  offLabel,
  confirmTitle,
  confirmDescription,
  confirmLabel,
  extra,
  successMessage,
  onConfirm,
  disabled = false,
}: {
  checked: boolean
  /** Libellé accessible de l'interrupteur, ex. « Démarche Casier judiciaire active ». */
  label: string
  /** Texte affiché à côté : ex. « Active » / « Inactive ». */
  onLabel: string
  offLabel: string
  confirmTitle: (next: boolean) => React.ReactNode
  confirmDescription?: (next: boolean) => React.ReactNode
  confirmLabel?: (next: boolean) => string
  extra?: (next: boolean) => React.ReactNode
  successMessage?: (next: boolean) => string
  onConfirm: (next: boolean) => Promise<ActionResult<unknown>>
  disabled?: boolean
}) {
  const router = useRouter()
  const [optimistic, setOptimistic] = useOptimistic(checked)
  const [, startTransition] = useTransition()
  // `next` est conservé à la fermeture pour que le texte ne change pas pendant l'animation.
  const [open, setOpen] = useState(false)
  const [next, setNext] = useState(!checked)

  async function confirm() {
    let result: ActionResult<unknown>
    try {
      result = await onConfirm(next)
    } catch {
      result = { ok: false, error: "Une erreur est survenue" }
    }
    if (!result.ok) {
      toast.error(result.error)
      return false
    }
    // L'état optimiste tient jusqu'à ce que le rafraîchissement apporte la nouvelle valeur.
    startTransition(() => {
      setOptimistic(next)
      router.refresh()
    })
    if (successMessage) toast.success(successMessage(next))
  }

  return (
    <>
      <label className="inline-flex items-center gap-2 text-sm">
        <Switch
          checked={optimistic}
          onCheckedChange={(value) => {
            setNext(value)
            setOpen(true)
          }}
          disabled={disabled}
          aria-label={label}
        />
        <span className={optimistic ? "font-medium text-foreground" : "text-muted-foreground"}>
          {optimistic ? onLabel : offLabel}
        </span>
      </label>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={confirmTitle(next)}
        description={confirmDescription?.(next)}
        confirmLabel={confirmLabel?.(next)}
        onConfirm={confirm}
      >
        {extra?.(next)}
      </ConfirmDialog>
    </>
  )
}
