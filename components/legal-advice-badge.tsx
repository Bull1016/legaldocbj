import { legalAdviceStatusLabel, legalAdviceStatusStyle } from "@/lib/legal-advice"
import { cn } from "@/lib/utils"

export function LegalAdviceBadge({ status }: { status: string }) {
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", legalAdviceStatusStyle(status))}>
      {legalAdviceStatusLabel(status)}
    </span>
  )
}
