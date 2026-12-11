"use client"

import { useCallback, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/**
 * Boîte de confirmation contrôlée. `onConfirm` peut être asynchrone : le bouton affiche un état
 * de chargement, la boîte ne se ferme pas pendant l'appel, et reste ouverte si `onConfirm` renvoie `false`.
 * `children` permet d'ajouter des champs (ex. un prix) : Entrée dans un champ vaut confirmation.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  destructive = false,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  description?: React.ReactNode
  children?: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
  onConfirm: () => Promise<boolean | void> | boolean | void
}) {
  const [pending, setPending] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (pending) return
    setPending(true)
    try {
      const keepOpen = (await onConfirm()) === false
      if (!keepOpen) onOpenChange(false)
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
    >
      <DialogContent showCloseButton={!pending}>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
              {cancelLabel}
            </Button>
            <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={pending}>
              {pending ? "Patientez…" : confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export type ConfirmOptions = {
  title: string
  description?: string
  /** Libellé précis du bouton (« Supprimer le brouillon », pas « OK »). */
  confirmLabel: string
  destructive?: boolean
}

/**
 * Version impérative de `ConfirmDialog`, pour remplacer `window.confirm` :
 *
 * ```tsx
 * const [confirm, confirmDialog] = useConfirm()
 * if (!(await confirm({ title: "Supprimer ?", confirmLabel: "Supprimer", destructive: true }))) return
 * // … et rendre {confirmDialog} dans le JSX.
 * ```
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, React.ReactNode] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((value: boolean) => void) | null>(null)

  const settle = useCallback((value: boolean) => {
    resolver.current?.(value)
    resolver.current = null
  }, [])

  const confirm = useCallback(
    (next: ConfirmOptions) => {
      settle(false)
      setOptions(next)
      return new Promise<boolean>((resolve) => {
        resolver.current = resolve
      })
    },
    [settle],
  )

  const dialog = (
    <ConfirmDialog
      open={options !== null}
      onOpenChange={(open) => {
        if (open) return
        settle(false)
        setOptions(null)
      }}
      title={options?.title}
      description={options?.description}
      confirmLabel={options?.confirmLabel}
      destructive={options?.destructive}
      onConfirm={() => settle(true)}
    />
  )

  return [confirm, dialog]
}
