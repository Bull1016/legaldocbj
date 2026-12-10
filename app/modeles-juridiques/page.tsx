import type { Metadata } from "next"
import { and, asc, eq, gt } from "drizzle-orm"
import { SiteHeader } from "@/components/site-header"
import { TemplateLibrary, type LibraryTemplate } from "@/components/template-library"
import { db } from "@/lib/db"
import { legalTemplate, subscription } from "@/lib/db/schema"
import { getSessionUser } from "@/lib/session"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Modèles d'actes juridiques",
  description: "Modèles d'actes et de contrats conformes au droit OHADA, à personnaliser et télécharger : statuts, contrats, procès-verbaux.",
  alternates: { canonical: "/modeles-juridiques" },
}

export default async function ModelesJuridiquesPage() {
  const user = await getSessionUser()
  const [templates, [activeSubscription]] = await Promise.all([
    db
      .select()
      .from(legalTemplate)
      .where(eq(legalTemplate.published, true))
      .orderBy(asc(legalTemplate.category), asc(legalTemplate.title)),
    user
      ? db
          .select({ id: subscription.id })
          .from(subscription)
          .where(and(eq(subscription.userId, user.id), eq(subscription.status, "active"), gt(subscription.endDate, new Date())))
          .limit(1)
      : Promise.resolve([] as { id: number }[]),
  ])
  const entitled = Boolean(activeSubscription)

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
      <main className="container mx-auto max-w-6xl flex-1 px-4 py-12">
        {library.length === 0 ? (
          <p className="text-center text-muted-foreground">La bibliothèque de modèles sera bientôt disponible.</p>
        ) : (
          <TemplateLibrary templates={library} />
        )}
      </main>
    </div>
  )
}
