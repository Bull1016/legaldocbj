import type { Metadata } from "next"
import { asc, eq } from "drizzle-orm"
import { SiteHeader } from "@/components/site-header"
import { TemplateLibrary, type LibraryTemplate } from "@/components/template-library"
import { db } from "@/lib/db"
import { legalTemplate } from "@/lib/db/schema"
import { getEntitlements } from "@/lib/entitlements"
import { getSessionUser } from "@/lib/session"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Modèles d'actes juridiques",
  description: "Modèles d'actes et de contrats conformes au droit OHADA, à personnaliser et télécharger : statuts, contrats, procès-verbaux.",
  alternates: { canonical: "/modeles-juridiques" },
}

export default async function ModelesJuridiquesPage() {
  const user = await getSessionUser()
  const [templates, rights] = await Promise.all([
    db
      .select()
      .from(legalTemplate)
      .where(eq(legalTemplate.published, true))
      .orderBy(asc(legalTemplate.category), asc(legalTemplate.title)),
    user ? getEntitlements(user.id) : Promise.resolve(null),
  ])
  // Droit « bibliothèque complète » de l'abonnement actif (lib/plans.ts, lot G).
  const entitled = Boolean(rights?.templateLibrary)

  // Le texte d'un modèle réservé n'est jamais envoyé au navigateur d'un non-abonné.
  const library: LibraryTemplate[] = templates.map((t) => ({
    id: t.id,
    title: t.title,
    category: t.category,
    description: t.description,
    isFree: t.isFree,
    fields: t.fields ?? [],
    templateText: t.isFree || entitled ? t.content : null,
  }))

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main id="contenu" className="container mx-auto max-w-6xl flex-1 px-4 py-12">
        {library.length === 0 ? (
          <p className="text-center text-muted-foreground">La bibliothèque de modèles sera bientôt disponible.</p>
        ) : (
          <TemplateLibrary templates={library} />
        )}
      </main>
    </div>
  )
}
