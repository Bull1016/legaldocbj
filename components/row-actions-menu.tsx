"use client"

import { MoreHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

/**
 * Bouton « ⋯ » d'une ligne de tableau, qui ouvre un menu d'actions.
 * Les enfants sont des <DropdownMenuItem> (lien : `render={<Link href="…" />}`).
 */
export function RowActionsMenu({
  label,
  children,
}: {
  /** Libellé accessible, ex. « Actions pour Casier judiciaire ». */
  label: string
  children: React.ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} />}>
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
