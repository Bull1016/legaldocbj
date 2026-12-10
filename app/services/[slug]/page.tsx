import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, FileText, CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { SiteHeader } from "@/components/site-header"
import { WhatsAppButton } from "@/components/whatsapp-button"
import { getDocumentTypeBySlug } from "@/lib/queries"
import { loadFormDefinition } from "@/lib/questionnaire"
import { buildLayout, type FormFieldDef } from "@/lib/form-logic"
import { getSessionUser } from "@/lib/session"
import { formatPrice, FIELD_TYPES } from "@/lib/status"

export const dynamic = "force-dynamic"

export default async function ServiceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const service = await getDocumentTypeBySlug(slug)
  if (!service) notFound()

  const layout = buildLayout(await loadFormDefinition(service.id))
  const user = await getSessionUser()
  // Visiteur : questionnaire sans compte (compte et paiement à la fin). Client connecté :
  // assistant de l'espace client, avec sauvegarde automatique du brouillon.
  const cta = user ? `/dashboard/nouvelle-demande?service=${service.slug}` : `/services/${service.slug}/commencer`

  const typeLabel = (t: string) => FIELD_TYPES.find((f) => f.value === t)?.label ?? t

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">
        <Link
          href="/#services"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Toutes les démarches
        </Link>

        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 place-items-center rounded-lg bg-accent text-accent-foreground">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              {service.category && (
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {service.category}
                </span>
              )}
              <h1 className="font-serif text-3xl font-semibold text-balance">{service.name}</h1>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-semibold">{formatPrice(service.price)}</div>
          </div>
        </div>

        {service.description && (
          <p className="mt-5 max-w-2xl leading-relaxed text-muted-foreground">{service.description}</p>
        )}

        <Card className="mt-8 p-6">
          <h2 className="font-serif text-lg font-semibold">Pièces et informations à fournir</h2>
          {layout.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Aucune information supplémentaire n&apos;est requise pour cette démarche.
            </p>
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
        </Card>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button size="lg" nativeButton={false} render={<Link href={cta} />}>
            Démarrer cette demande
          </Button>
          <WhatsAppButton size="lg" topic={service.name} label="Une question ? WhatsApp" />
          {!user && (
            <p className="text-sm text-muted-foreground">
              Sans engagement : le compte et le paiement viennent à la fin.{" "}
              <Link href={`/sign-in?next=/services/${service.slug}`} className="font-medium text-primary underline">
                Déjà client ?
              </Link>
            </p>
          )}
        </div>
      </main>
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
