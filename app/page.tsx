import type { Metadata } from "next"
import Link from "next/link"
import Image from "next/image"
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  ClipboardList,
  CreditCard,
  FilePen,
  Briefcase,
  Lock,
  Quote,
  ShieldCheck,
  Stamp,
  UserRound,
} from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { ServiceCard } from "@/components/service-card"
import { JsonLd } from "@/components/json-ld"
import { getActiveDocumentTypes } from "@/lib/queries"
import { groupCatalog } from "@/lib/catalog"
import { organizationJsonLd } from "@/lib/seo"
import { getPublishedTestimonials, getTrustStats } from "@/lib/trust"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  alternates: { canonical: "/" },
}

// Icône de chaque catégorie prévue (ancre de CATALOG_SECTIONS).
const SECTION_ICONS: Record<string, React.ReactNode> = {
  creer: <Building2 className="h-5 w-5" aria-hidden="true" />,
  modifier: <FilePen className="h-5 w-5" aria-hidden="true" />,
  gerer: <Briefcase className="h-5 w-5" aria-hidden="true" />,
  fermer: <Lock className="h-5 w-5" aria-hidden="true" />,
  proteger: <Stamp className="h-5 w-5" aria-hidden="true" />,
  particuliers: <UserRound className="h-5 w-5" aria-hidden="true" />,
}

export default async function HomePage() {
  const [services, testimonials, stats] = await Promise.all([
    getActiveDocumentTypes(),
    getPublishedTestimonials({ limit: 3 }),
    getTrustStats(),
  ])
  const sections = groupCatalog(services)
  const businessSections = sections.filter((s) => s.business)
  const personalSections = sections.filter((s) => !s.business)
  // Mises en avant : la première démarche de chaque catégorie entreprise.
  const featured = businessSections.map((s) => s.services[0]).filter(Boolean).slice(0, 6)
  const hasStats = stats.completedCount !== null || stats.averageDelayLabel !== null

  return (
    <div className="flex min-h-dvh flex-col">
      <JsonLd data={organizationJsonLd()} />
      <SiteHeader />

      <main id="contenu" className="flex-1">
        {/* Hero : l'entreprise d'abord */}
        <section className="relative overflow-hidden">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Des juristes, des prix tout compris, un suivi en ligne
              </span>
              <h1 className="mt-5 font-serif text-4xl font-semibold leading-tight text-balance md:text-5xl">
                Créez, gérez et faites évoluer votre entreprise au Bénin
              </h1>
              <p className="mt-4 max-w-md text-pretty leading-relaxed text-muted-foreground">
                Statuts, immatriculation, changement de gérant, approbation des comptes, dissolution, dépôt de marque :
                répondez à un questionnaire en ligne, un juriste s&apos;occupe du reste.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href="/services#creer" className={buttonVariants({ size: "lg" })}>
                  Créer mon entreprise
                </Link>
                <Link href="/services" className={buttonVariants({ variant: "outline", size: "lg" })}>
                  Toutes les démarches
                </Link>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                Vous hésitez sur la forme ?{" "}
                <Link href="/quiz-forme-juridique" className="font-medium text-primary underline">
                  Faites le test en 2 minutes
                </Link>
                .
              </p>
            </div>

            <div className="relative">
              <div className="overflow-hidden rounded-2xl border border-border shadow-sm">
                <Image
                  src="/hero-legal.webp"
                  alt="Bureau de services juridiques avec documents officiels organisés"
                  width={720}
                  height={560}
                  sizes="(min-width: 1024px) 560px, 100vw"
                  className="h-full w-full object-cover"
                  priority
                />
              </div>
            </div>
          </div>
        </section>

        {/* Indicateurs réels (masqués tant que l'échantillon est trop faible) */}
        {hasStats && (
          <section aria-label="Nos chiffres" className="border-t border-border">
            <dl className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-16 gap-y-6 px-4 py-8 text-center">
              {stats.completedCount !== null && (
                <div>
                  <dt className="text-sm text-muted-foreground">Dossiers menés à terme</dt>
                  <dd className="font-serif text-3xl font-semibold">{stats.completedCount.toLocaleString("fr-FR")}</dd>
                </div>
              )}
              {stats.averageDelayLabel !== null && (
                <div>
                  <dt className="text-sm text-muted-foreground">Délai moyen de traitement (12 mois)</dt>
                  <dd className="font-serif text-3xl font-semibold">{stats.averageDelayLabel}</dd>
                </div>
              )}
            </dl>
          </section>
        )}

        {/* Catégories entreprise */}
        <section id="services" className="border-t border-border bg-card/40">
          <div className="mx-auto max-w-6xl px-4 py-16 md:py-20">
            <div className="mb-10 max-w-2xl">
              <h2 className="font-serif text-3xl font-semibold text-balance">Toute la vie de votre entreprise</h2>
              <p className="mt-3 leading-relaxed text-muted-foreground">
                De la création à la fermeture, chaque démarche précise son prix, son délai et les pièces à fournir.
              </p>
            </div>

            {sections.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card p-12 text-center">
                <p className="text-muted-foreground">Le catalogue est en cours de préparation. Revenez très bientôt.</p>
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {businessSections.map((section) => (
                    <Link
                      key={section.anchor}
                      href={`/services#${section.anchor}`}
                      className="group flex items-start gap-4 rounded-xl border border-border bg-card p-5 transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-md"
                    >
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                        {SECTION_ICONS[section.anchor] ?? <Building2 className="h-5 w-5" aria-hidden="true" />}
                      </span>
                      <span className="flex-1">
                        <span className="flex items-center gap-1 font-serif text-lg font-semibold">
                          {section.title}
                          <ArrowRight className="h-4 w-4 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                        </span>
                        <span className="mt-1 block text-sm text-muted-foreground">
                          {section.services.length} démarche{section.services.length > 1 ? "s" : ""}
                          {section.intro ? ` · ${section.intro}` : ""}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>

                {featured.length > 0 && (
                  <>
                    <h3 className="mb-5 mt-14 font-serif text-xl font-semibold">Les démarches les plus demandées</h3>
                    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                      {featured.map((service) => (
                        <ServiceCard key={service.id} service={service} href={`/services/${service.slug}`} />
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </section>

        {/* Particuliers, en second */}
        {personalSections.map((section) => (
          <section key={section.anchor} className="border-t border-border" aria-labelledby={`home-${section.anchor}`}>
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-10">
              <div className="max-w-xl">
                <h2 id={`home-${section.anchor}`} className="flex items-center gap-2 font-serif text-2xl font-semibold">
                  {SECTION_ICONS[section.anchor]} {section.title}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {section.services.map((s) => s.name).join(" · ")}
                </p>
              </div>
              <Link href={`/services#${section.anchor}`} className={buttonVariants({ variant: "outline" })}>
                Voir les démarches
              </Link>
            </div>
          </section>
        ))}

        {/* Process */}
        <section id="process" className="border-t border-border">
          <div className="mx-auto max-w-6xl px-4 py-16 md:py-20">
            <h2 className="mb-10 font-serif text-3xl font-semibold text-balance">Comment ça marche</h2>
            <div className="grid gap-8 md:grid-cols-3">
              {[
                {
                  icon: <ClipboardList className="h-5 w-5" aria-hidden="true" />,
                  title: "Répondez au questionnaire",
                  text: "En ligne, sans créer de compte au départ. Le prix est affiché avant de commencer, frais légaux compris.",
                },
                {
                  icon: <CreditCard className="h-5 w-5" aria-hidden="true" />,
                  title: "Payez et déposez vos pièces",
                  text: "Un seul paiement sécurisé (Mobile Money ou carte), puis vos pièces justificatives dans votre espace.",
                },
                {
                  icon: <BadgeCheck className="h-5 w-5" aria-hidden="true" />,
                  title: "Un juriste s'occupe de tout",
                  text: "Il vérifie le dossier, vous écrit si besoin, accomplit les formalités et dépose vos documents finaux.",
                },
              ].map((step) => (
                <div key={step.title} className="rounded-xl border border-border bg-card p-6">
                  <span className="grid h-11 w-11 place-items-center rounded-lg bg-primary/10 text-primary">{step.icon}</span>
                  <h3 className="mt-4 font-serif text-lg font-semibold">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Témoignages réels (consentement recueilli), masqués s'il n'y en a pas */}
        {testimonials.length > 0 && (
          <section className="border-t border-border bg-card/40" aria-labelledby="temoignages">
            <div className="mx-auto max-w-6xl px-4 py-16">
              <h2 id="temoignages" className="mb-8 font-serif text-3xl font-semibold">
                Ils nous ont confié leurs démarches
              </h2>
              <div className="grid gap-5 md:grid-cols-3">
                {testimonials.map((t) => (
                  <figure key={t.id} className="flex flex-col rounded-xl border border-border bg-card p-6">
                    <Quote className="h-5 w-5 text-primary" aria-hidden="true" />
                    <blockquote className="mt-3 flex-1 leading-relaxed">{t.content}</blockquote>
                    <figcaption className="mt-4 text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{t.authorName}</span>
                      {t.authorDetail ? ` · ${t.authorDetail}` : ""}
                      {t.serviceName ? <span className="block text-xs">{t.serviceName}</span> : null}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* FAQ */}
        <section id="faq" className="border-t border-border">
          <div className="mx-auto max-w-3xl px-4 py-16 md:py-20">
            <h2 className="mb-8 font-serif text-3xl font-semibold text-balance">Questions fréquentes</h2>
            <div className="space-y-6">
              {[
                {
                  q: "Qui traite mon dossier ?",
                  a: "Un juriste de notre équipe vérifie chaque dossier avant les formalités et reste joignable depuis votre espace.",
                },
                {
                  q: "Mes documents sont-ils en sécurité ?",
                  a: "Vos informations et pièces jointes sont stockées de manière sécurisée et ne sont accessibles qu'aux personnes habilitées à traiter votre dossier.",
                },
                {
                  q: "Combien de temps prend une démarche ?",
                  a: "Chaque démarche indique son délai sur sa page. Vous suivez l'avancement de votre dossier en temps réel depuis votre espace.",
                },
              ].map((item) => (
                <div key={item.q} className="border-b border-border pb-6">
                  <h3 className="font-medium">{item.q}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
                </div>
              ))}
            </div>
            <p className="mt-8 text-sm text-muted-foreground">
              Envie de savoir qui nous sommes ?{" "}
              <Link href="/a-propos" className="font-medium text-primary underline">
                Découvrez l&apos;équipe
              </Link>
              .
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
