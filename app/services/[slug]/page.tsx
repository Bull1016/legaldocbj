import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, FileText, CheckCircle2, Check, Clock, Quote, ShieldCheck } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { WhatsAppButton } from "@/components/whatsapp-button"
import { JsonLd } from "@/components/json-ld"
import { getDocumentTypeBySlug } from "@/lib/queries"
import { loadFormDefinition } from "@/lib/questionnaire"
import { buildLayout, effectivePhase, type FormFieldDef } from "@/lib/form-logic"
import { getSessionUser } from "@/lib/session"
import { formatPrice, FIELD_TYPES } from "@/lib/status"
import { getPricingCatalog } from "@/lib/offers"
import { isOptionAvailable, offerTotal, startingPrice } from "@/lib/pricing"
import { planName } from "@/lib/plans"
import { serviceMetaDescription, serviceMetaTitle, type ServiceStepContent } from "@/lib/service-content"
import { faqJsonLd, serviceJsonLd } from "@/lib/seo"
import { getPublishedTestimonials } from "@/lib/trust"

export const dynamic = "force-dynamic"

/** Déroulé affiché quand la démarche n'a pas le sien (parcours des lots C et D1). */
const DEFAULT_STEPS: ServiceStepContent[] = [
  { title: "Vous répondez au questionnaire", text: "En ligne, sans compte, en quelques minutes. Vos réponses sont gardées sur votre appareil." },
  { title: "Vous créez votre compte et payez", text: "Un seul paiement sécurisé (Mobile Money ou carte) : honoraires et frais légaux." },
  { title: "Vous déposez vos pièces", text: "Depuis votre espace, au format PDF ou photo." },
  { title: "Un juriste traite votre dossier", text: "Il vérifie tout, vous écrit si besoin et accomplit les formalités." },
  { title: "Vous recevez vos documents", text: "Les documents finaux sont disponibles dans votre espace, avec votre reçu." },
]

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const service = await getDocumentTypeBySlug(slug)
  if (!service) return { title: "Démarche introuvable", robots: { index: false } }
  const title = serviceMetaTitle(service)
  const description = serviceMetaDescription(service)
  return {
    title,
    description,
    alternates: { canonical: `/services/${service.slug}` },
    openGraph: { title, description, url: `/services/${service.slug}`, type: "website" },
  }
}

export default async function ServiceDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const service = await getDocumentTypeBySlug(slug)
  if (!service) notFound()

  const [definition, pricing, user, testimonials] = await Promise.all([
    loadFormDefinition(service.id),
    getPricingCatalog(service.id),
    getSessionUser(),
    getPublishedTestimonials({ documentTypeId: service.id, limit: 3 }),
  ])
  const layout = buildLayout(definition)
  const fromPrice = startingPrice(pricing) ?? service.price
  // Visiteur : questionnaire sans compte (compte et paiement à la fin). Client connecté :
  // assistant de l'espace client, avec sauvegarde automatique du brouillon.
  const cta = user ? `/dashboard/nouvelle-demande?service=${service.slug}` : `/services/${service.slug}/commencer`
  const steps = service.steps.length > 0 ? service.steps : DEFAULT_STEPS
  // Pièces justificatives (phase « documents ») : listées à part, demandées après le paiement.
  const documents = definition.fields.filter((f) => effectivePhase(f) === "documents")

  const faqLd = faqJsonLd(service.faq)

  const typeLabel = (t: string) => FIELD_TYPES.find((f) => f.value === t)?.label ?? t

  return (
    <div className="flex min-h-dvh flex-col">
      <JsonLd
        data={[
          serviceJsonLd({
            name: service.name,
            slug: service.slug,
            description: serviceMetaDescription(service) ?? null,
            category: service.category,
            offers: pricing.offers.map((o) => ({ name: o.name, total: offerTotal(o) })),
          }),
          ...(faqLd ? [faqLd] : []),
        ]}
      />
      <SiteHeader />
      <main id="contenu" className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">
        <nav aria-label="Fil d'Ariane" className="text-sm text-muted-foreground">
          <Link href="/services" className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Toutes les démarches
          </Link>
        </nav>

        {/* Promesse */}
        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              {service.category && (
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{service.category}</span>
              )}
              <h1 className="font-serif text-3xl font-semibold text-balance">{service.name}</h1>
              {service.tagline && <p className="mt-2 max-w-xl text-lg text-pretty text-foreground/90">{service.tagline}</p>}
            </div>
          </div>
          <div className="text-right">
            {pricing.offers.length > 1 && <div className="text-xs text-muted-foreground">À partir de</div>}
            <div className="tabular-nums text-2xl font-semibold">{formatPrice(fromPrice)}</div>
            <div className="text-xs text-muted-foreground">frais légaux compris</div>
            {service.delayLabel && (
              <div className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {service.delayLabel}
              </div>
            )}
          </div>
        </div>

        {service.description && <p className="mt-5 max-w-2xl leading-relaxed text-muted-foreground">{service.description}</p>}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href={cta} className={buttonVariants({ size: "lg" })}>
            Commencer
          </Link>
          <WhatsAppButton size="lg" topic={service.name} label="Une question ? WhatsApp" />
        </div>

        {/* Ce qui est inclus */}
        {service.includes.length > 0 && (
          <section className="mt-10" aria-labelledby="inclus">
            <h2 id="inclus" className="font-serif text-xl font-semibold">
              Ce qui est inclus
            </h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {service.includes.map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" /> {item}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Formules */}
        {pricing.offers.length > 0 && (
          <section className="mt-10" aria-labelledby="formules">
            <h2 id="formules" className="font-serif text-xl font-semibold">
              {pricing.offers.length > 1 ? "Nos formules" : "Tarif"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Prix tout compris : nos honoraires et les frais légaux, que nous reversons pour vous à l&apos;administration.
            </p>
            <div className={`mt-4 grid gap-4 ${pricing.offers.length > 1 ? "md:grid-cols-3" : ""}`}>
              {pricing.offers.map((offer) => {
                const fees = offerTotal(offer) - offer.price
                const options = pricing.options.filter((o) => isOptionAvailable(o, offer.key))
                return (
                  <Card key={offer.key} className={`relative flex flex-col gap-3 p-5 ${offer.highlight ? "border-primary ring-1 ring-primary" : ""}`}>
                    {offer.highlight && pricing.offers.length > 1 && (
                      <span className="absolute -top-2.5 right-4 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                        Recommandée
                      </span>
                    )}
                    <div>
                      <h3 className="font-semibold">{offer.name}</h3>
                      <p className="tabular-nums text-2xl font-semibold">{formatPrice(offerTotal(offer))}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatPrice(offer.price)} d&apos;honoraires{fees > 0 ? ` + ${formatPrice(fees)} de frais légaux` : ""}
                      </p>
                      {offer.includedFromPlan && (
                        <Link
                          href="/abonnements"
                          className="mt-1 inline-flex rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success hover:underline"
                        >
                          Incluse : honoraires offerts dès le {planName(offer.includedFromPlan)}
                        </Link>
                      )}
                    </div>
                    {offer.description && <p className="text-sm text-muted-foreground">{offer.description}</p>}
                    {offer.features.length > 0 && (
                      <ul className="flex flex-col gap-1.5 text-sm">
                        {offer.features.map((f) => (
                          <li key={f} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" /> {f}
                          </li>
                        ))}
                      </ul>
                    )}
                    {offer.delayLabel && (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {offer.delayLabel}
                      </p>
                    )}
                    {options.length > 0 && (
                      <p className="mt-auto text-xs text-muted-foreground">
                        En option : {options.map((o) => `${o.name} (+ ${formatPrice(o.price)})`).join(", ")}
                      </p>
                    )}
                  </Card>
                )
              })}
            </div>
          </section>
        )}

        {/* Déroulé */}
        <section className="mt-10" aria-labelledby="deroule">
          <h2 id="deroule" className="font-serif text-xl font-semibold">
            Comment ça se passe
          </h2>
          <ol className="mt-4 space-y-4">
            {steps.map((step, index) => (
              <li key={`${index}-${step.title}`} className="flex gap-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                  {index + 1}
                </span>
                <div>
                  <h3 className="font-medium">{step.title}</h3>
                  {step.text && <p className="text-sm text-muted-foreground">{step.text}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Informations et pièces */}
        <Card className="mt-10 p-6">
          <h2 className="font-serif text-xl font-semibold">Informations demandées</h2>
          {layout.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Aucune information supplémentaire n&apos;est requise pour cette démarche.</p>
          ) : (
            <ol className="mt-4 space-y-6">
              {layout.map((step, stepIndex) => (
                <li key={step.key}>
                  {layout.length > 1 && (
                    <h3 className="mb-3 text-sm font-semibold">
                      Étape {stepIndex + 1} · {step.step.title}
                    </h3>
                  )}
                  <ul className="space-y-3">
                    {step.items.map((item) =>
                      item.kind === "field" ? (
                        <FieldLine key={item.field.id} field={item.field} typeLabel={typeLabel(item.field.type)} />
                      ) : (
                        <li key={`g${item.group.id}`} className="flex items-start gap-3">
                          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                          <div>
                            <span className="font-medium">{item.group.label}</span>
                            <span className="ml-1 text-xs text-muted-foreground">
                              ({item.group.minItems > 0 ? `${item.group.minItems} à ` : "jusqu'à "}
                              {item.group.maxItems}), pour chacun :
                            </span>
                            <ul className="mt-2 space-y-2">
                              {item.fields.map((f) => (
                                <FieldLine key={f.id} field={f} typeLabel={typeLabel(f.type)} nested />
                              ))}
                            </ul>
                          </div>
                        </li>
                      )
                    )}
                  </ul>
                </li>
              ))}
            </ol>
          )}
          {documents.length > 0 && (
            <p className="mt-6 flex items-start gap-2 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              Les pièces justificatives ({documents.map((d) => d.label).join(", ")}) se déposent après le paiement, dans
              votre espace sécurisé.
            </p>
          )}
        </Card>

        {/* Témoignages réels de cette démarche */}
        {testimonials.length > 0 && (
          <section className="mt-10" aria-labelledby="avis">
            <h2 id="avis" className="font-serif text-xl font-semibold">
              Ils sont passés par là
            </h2>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {testimonials.map((t) => (
                <figure key={t.id} className="rounded-xl border border-border bg-card p-5">
                  <Quote className="h-4 w-4 text-primary" aria-hidden="true" />
                  <blockquote className="mt-2 text-sm leading-relaxed">{t.content}</blockquote>
                  <figcaption className="mt-3 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{t.authorName}</span>
                    {t.authorDetail ? ` · ${t.authorDetail}` : ""}
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        {/* FAQ */}
        {service.faq.length > 0 && (
          <section className="mt-10" aria-labelledby="faq-demarche">
            <h2 id="faq-demarche" className="font-serif text-xl font-semibold">
              Questions fréquentes
            </h2>
            <div className="mt-4 divide-y divide-border rounded-xl border border-border bg-card">
              {service.faq.map((item) => (
                <details key={item.question} className="group p-4">
                  <summary className="cursor-pointer list-none font-medium marker:hidden">
                    <span className="flex items-center justify-between gap-3">
                      {item.question}
                      <span aria-hidden="true" className="text-muted-foreground transition-transform group-open:rotate-45">
                        +
                      </span>
                    </span>
                  </summary>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        <div className="mt-10 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-6">
          <Link href={cta} className={buttonVariants({ size: "lg" })}>
            Commencer ma démarche
          </Link>
          {!user ? (
            <p className="text-sm text-muted-foreground">
              Sans engagement : le compte et le paiement viennent à la fin.{" "}
              <Link href={`/sign-in?next=/services/${service.slug}`} className="font-medium text-primary underline">
                Déjà client ?
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Votre brouillon est enregistré au fil de la saisie.</p>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

function FieldLine({ field, typeLabel, nested = false }: { field: FormFieldDef; typeLabel: string; nested?: boolean }) {
  return (
    <li className="flex items-start gap-3">
      <CheckCircle2 className={`mt-0.5 shrink-0 text-primary ${nested ? "h-4 w-4" : "h-5 w-5"}`} aria-hidden="true" />
      <div>
        <span className="font-medium">{field.label}</span>
        {field.required && <span className="ml-1 text-xs text-muted-foreground">(obligatoire{field.visibleIf ? " selon vos réponses" : ""})</span>}
        <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{typeLabel}</span>
        {field.helpText && <p className="text-sm text-muted-foreground">{field.helpText}</p>}
      </div>
    </li>
  )
}
