import Link from "next/link"
import { Logo } from "@/components/brand"
import { WhatsAppButton } from "@/components/whatsapp-button"
import { SUPPORT_HOURS, WHATSAPP_NUMBER } from "@/lib/contact"

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 py-8 text-sm text-muted-foreground md:flex-row">
        <div className="flex flex-col items-center gap-2 md:items-start">
          <Logo className="text-base" />
          <p>© {new Date().getFullYear()} LegalDoc BJ. Tous droits réservés.</p>
        </div>
        <nav className="flex flex-wrap justify-center gap-x-4 gap-y-1" aria-label="Liens utiles">
          <Link href="/services" className="hover:text-foreground">Démarches</Link>
          <Link href="/a-propos" className="hover:text-foreground">Qui sommes-nous</Link>
          <Link href="/mentions-legales" className="hover:text-foreground">Mentions légales</Link>
          <Link href="/cgu" className="hover:text-foreground">CGU</Link>
          <Link href="/confidentialite" className="hover:text-foreground">Confidentialité</Link>
          <Link href="/faq" className="hover:text-foreground">FAQ</Link>
        </nav>
        {WHATSAPP_NUMBER && (
          <div className="flex flex-col items-center gap-1 md:items-end">
            <span className="font-medium text-foreground">Une question ?</span>
            <WhatsAppButton label="Écrire sur WhatsApp" />
            {SUPPORT_HOURS && <span className="text-xs">{SUPPORT_HOURS}</span>}
          </div>
        )}
      </div>
    </footer>
  )
}
