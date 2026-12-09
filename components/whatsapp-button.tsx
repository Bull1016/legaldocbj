import { MessageCircle } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { SUPPORT_HOURS, WHATSAPP_NUMBER, whatsAppLink } from "@/lib/contact"
import { cn } from "@/lib/utils"

/**
 * Bouton « WhatsApp » vers l'assistance (wa.me). N'affiche rien tant que
 * NEXT_PUBLIC_WHATSAPP_NUMBER n'est pas renseigné (décision D8).
 */
export function WhatsAppButton({
  topic,
  variant = "outline",
  size = "sm",
  showHours = false,
  className,
  label = "WhatsApp",
}: {
  /** Nom public d'une démarche, repris dans le message prérempli. */
  topic?: string
  variant?: "outline" | "ghost" | "default"
  size?: "sm" | "default" | "lg"
  showHours?: boolean
  className?: string
  label?: string
}) {
  const href = whatsAppLink(WHATSAPP_NUMBER, topic)
  if (!href) return null
  return (
    <span className={cn("inline-flex flex-col items-start gap-1", className)}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({ variant, size })}
        aria-label={`${label} : écrire à l'assistance LegalDoc BJ (nouvelle fenêtre)`}
      >
        <MessageCircle className="h-4 w-4" aria-hidden="true" />
        {label}
      </a>
      {showHours && SUPPORT_HOURS && <span className="text-xs text-muted-foreground">{SUPPORT_HOURS}</span>}
    </span>
  )
}
