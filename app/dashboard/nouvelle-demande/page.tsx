import { redirect } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Card } from "@/components/ui/card"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { ServiceCard } from "@/components/service-card"
import { RequestWizard } from "@/components/request-wizard/request-wizard"
import { getSessionUser } from "@/lib/session"
import { getActiveDocumentTypes, getDocumentTypeBySlug, getMyCompanies } from "@/lib/queries"
import { loadFormDefinition } from "@/lib/questionnaire"
import { getPricingCatalog } from "@/lib/offers"
import { formatPrice } from "@/lib/status"


export default async function NewRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string; forme?: string; brouillon?: string }>
}) {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard/nouvelle-demande")
  const { service, forme, brouillon } = await searchParams
  // Brouillon déjà créé par la sauvegarde automatique : reprise sur sa page de modification
  // (la page vérifie l'appartenance).
  const draftId = brouillon ? parsePublicId(brouillon) : null
  if (draftId) redirect(`/dashboard/demandes/${draftId}/modifier`)
  const slug = service ?? (forme ? "creation-entreprise" : undefined)

  const selected = slug ? await getDocumentTypeBySlug(slug) : null

  return (
    <DashboardShell user={user} nav={clientNav} currentPath="/dashboard/nouvelle-demande" title="Nouvelle demande">
      {!selected ? (
        <>
          <p className="mb-6 text-muted-foreground">Choisissez la démarche que vous souhaitez effectuer.</p>
          <ServicePicker />
        </>
      ) : (
        <>
          <Link
            href="/dashboard/nouvelle-demande"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Changer de démarche
          </Link>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              {selected.category && (
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {selected.category}
                </span>
              )}
              <h2 className="font-serif text-2xl font-semibold text-balance">{selected.name}</h2>
            </div>
            <span className="text-lg font-semibold">
              <span className="text-sm font-normal text-muted-foreground">À partir de </span>
              <span className="tabular-nums">{formatPrice(selected.price)}</span>
            </span>
          </div>
          {selected.description && (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">{selected.description}</p>
          )}

          <Card className="mt-6 max-w-3xl p-6">
            <FormLoader
              userId={user.id}
              documentTypeId={selected.id}
              documentTypePublicId={selected.publicId}
              legalForm={forme}
            />
          </Card>
        </>
      )}
    </DashboardShell>
  )
}

async function ServicePicker() {
  const services = await getActiveDocumentTypes()
  if (services.length === 0) {
    return (
      <Card className="p-12 text-center text-muted-foreground">
        Aucune démarche n&apos;est disponible pour le moment.
      </Card>
    )
  }
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {services.map((s) => (
        <ServiceCard key={s.id} service={s} href={`/dashboard/nouvelle-demande?service=${s.slug}`} />
      ))}
    </div>
  )
}

async function FormLoader({
  userId,
  documentTypeId,
  documentTypePublicId,
  legalForm,
}: {
  userId: string
  documentTypeId: number
  documentTypePublicId: string
  legalForm?: string
}) {
  const [definition, pricing, { companies }] = await Promise.all([
    loadFormDefinition(documentTypeId),
    getPricingCatalog(documentTypeId, { userId }),
    getMyCompanies(),
  ])
  // Forme juridique suggérée par le quiz : préremplie si la démarche la propose.
  const legalFormField = definition.fields.find((f) => f.key === "legal_form" && f.groupId === null)
  const prefill: Record<string, string> = legalForm && legalFormField?.options?.includes(legalForm) ? { legal_form: legalForm } : {}
  return (
    <RequestWizard
      userId={userId}
      documentTypeId={documentTypePublicId}
      pricing={pricing}
      companies={companies.map((c) => ({ id: c.publicId, name: c.name }))}
      definition={definition}
      initialAnswers={{ values: prefill, groups: {} }}
      // Questionnaire seul : les pièces sont demandées après le paiement (D1).
      phase="questionnaire"
    />
  )
}
