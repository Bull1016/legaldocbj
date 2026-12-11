import type { Metadata } from "next"
import Link from "next/link"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { ServiceCard } from "@/components/service-card"
import { WhatsAppButton } from "@/components/whatsapp-button"
import { getActiveDocumentTypes } from "@/lib/queries"
import { groupCatalog } from "@/lib/catalog"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Toutes les démarches",
  description:
    "Créer, modifier, gérer ou fermer une entreprise au Bénin, protéger une marque, démarches des particuliers : prix tout compris, juristes, suivi en ligne.",
  alternates: { canonical: "/services" },
}

/** Catalogue des démarches par catégorie (lot F1). */
export default async function ServicesCatalogPage() {
  const sections = groupCatalog(await getActiveDocumentTypes())

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="contenu" className="mx-auto w-full max-w-6xl flex-1 px-4 py-12">
        <div className="max-w-2xl">
          <h1 className="font-serif text-4xl font-semibold text-balance">Toutes les démarches</h1>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Choisissez votre démarche : vous répondez au questionnaire en ligne, un juriste vérifie votre dossier et
            s&apos;occupe des formalités. Prix tout compris, frais légaux inclus.
          </p>
        </div>

        {sections.length > 1 && (
          <nav aria-label="Catégories" className="mt-8 flex flex-wrap gap-2">
            {sections.map((section) => (
              <Link
                key={section.anchor}
                href={`#${section.anchor}`}
                className="rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium transition-colors hover:border-primary/40 hover:text-primary"
              >
                {section.title}
              </Link>
            ))}
          </nav>
        )}

        {sections.length === 0 ? (
          <div className="mt-10 rounded-xl border border-dashed border-border bg-card p-12 text-center text-muted-foreground">
            Le catalogue est en cours de préparation. Revenez très bientôt.
          </div>
        ) : (
          <div className="mt-10 space-y-14">
            {sections.map((section) => (
              <section key={section.anchor} id={section.anchor} aria-labelledby={`${section.anchor}-titre`} className="scroll-mt-24">
                <h2 id={`${section.anchor}-titre`} className="font-serif text-2xl font-semibold">
                  {section.title}
                </h2>
                {section.intro && <p className="mt-1 text-muted-foreground">{section.intro}</p>}
                <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {section.services.map((service) => (
                    <ServiceCard key={service.id} service={service} href={`/services/${service.slug}`} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        <div className="mt-16 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-6">
          <div className="flex-1">
            <p className="font-semibold">Vous ne trouvez pas votre démarche ?</p>
            <p className="text-sm text-muted-foreground">
              Posez votre question à un juriste, ou laissez-vous guider pour choisir la forme de votre société.
            </p>
          </div>
          <Link href="/quiz-forme-juridique" className="text-sm font-medium text-primary underline">
            Quelle forme pour ma société ?
          </Link>
          <WhatsAppButton label="Écrire sur WhatsApp" />
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
