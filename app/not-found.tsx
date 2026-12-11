import Link from "next/link"
import { FileQuestion } from "lucide-react"
import { Logo } from "@/components/brand"
import { buttonVariants } from "@/components/ui/button"

export default function NotFound() {
  return (
    <main id="contenu" className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 text-center">
      <Link href="/" aria-label="Accueil">
        <Logo className="text-xl" />
      </Link>
      <FileQuestion className="h-12 w-12 text-muted-foreground" aria-hidden="true" />
      <div className="space-y-2">
        <h1 className="font-serif text-2xl font-semibold">Page introuvable</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          La page demandée n&apos;existe pas ou vous n&apos;y avez pas accès.
        </p>
      </div>
      <Link href="/" className={buttonVariants()}>
        Retour à l&apos;accueil
      </Link>
    </main>
  )
}
