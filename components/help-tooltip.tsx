"use client"

import { useState } from "react"
import { CircleHelp } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/**
 * Icône « ? » qui affiche une explication au survol, au focus clavier et au tap (mobile).
 * À placer à côté d'un <Label>, pas à l'intérieur : sinon son nom accessible s'ajoute à celui du champ.
 *
 * <div className="flex items-center gap-1.5">
 *   <Label htmlFor="order">Ordre de tri</Label>
 *   <HelpTooltip field="Ordre de tri">Position du champ dans le formulaire…</HelpTooltip>
 * </div>
 */
export function HelpTooltip({
  field,
  children,
  className,
}: {
  /** Nom du champ expliqué, pour le libellé lu par les lecteurs d'écran. */
  field: string
  children: React.ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        type="button"
        aria-label={`Aide : ${field}`}
        delay={200}
        // Sans cela, Base UI referme l'infobulle au clic et le tap mobile ne l'ouvrirait jamais.
        closeOnClick={false}
        // Le survol et le focus ouvrent l'infobulle ; le clic (ou tap) la bascule.
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <CircleHelp className="size-4" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent className="block max-w-xs text-left leading-relaxed">{children}</TooltipContent>
    </Tooltip>
  )
}
