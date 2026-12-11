import { Zap } from "lucide-react"

/** Indicateur « Prioritaire » du back-office : client abonné à une offre prioritaire (lot G). */
export function PriorityBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning ${className}`}
      title="Client abonné à une offre avec traitement prioritaire"
    >
      <Zap className="h-3 w-3" aria-hidden="true" /> Prioritaire
    </span>
  )
}
