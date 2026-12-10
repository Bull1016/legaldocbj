import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ShieldCheck } from "lucide-react"
import { Card } from "@/components/ui/card"
import { SiteHeader } from "@/components/site-header"
import { GuestRequestFlow } from "@/components/request-wizard/guest-request-flow"
import { getDocumentTypeBySlug } from "@/lib/queries"
import { loadFormDefinition } from "@/lib/questionnaire"
import { getSessionUser } from "@/lib/session"
import { formatPrice } from "@/lib/status"
import { isStaff } from "@/lib/roles"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const service = await getDocumentTypeBySlug(slug)
  return { title: service ? `${service.name} — commencer` : "Démarche introuvable" }
}

/** Questionnaire d'une démarche, accessible sans compte (lot C). */
export default async function StartServicePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ forme?: string }>
}) {
  const [{ slug }, { forme }] = await Promise.all([params, searchParams])
  const service = await getDocumentTypeBySlug(slug)
  if (!service) notFound()

  const [definition, user] = await Promise.all([loadFormDefinition(service.id), getSessionUser()])
  // Forme juridique suggérée par le quiz ou le simulateur : préremplie si la démarche la propose.
  const legalFormField = definition.fields.find((f) => f.key === "legal_form" && f.groupId === null)
  const prefill = forme && legalFormField?.options?.includes(forme) ? { legal_form: forme } : undefined
  const staff = user ? isStaff(user.role) : false

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <Link
          href={`/services/${service.slug}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour à la démarche
        </Link>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            {service.category && (
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{service.category}</span>
            )}
            <h1 className="font-serif text-3xl font-semibold text-balance">{service.name}</h1>
          </div>
          <span className="text-lg font-semibold">{formatPrice(service.price)}</span>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
          Sans engagement : répondez d&apos;abord, le compte et le paiement viennent à la fin. Les pièces justificatives
          sont demandées après le paiement.
        </p>

        <Card className="mt-6 p-6">
          {staff ? (
            <p className="text-sm text-muted-foreground">
              Vous êtes connecté avec un compte du personnel : les demandes se créent depuis un compte client.
            </p>
          ) : (
            <GuestRequestFlow
              documentTypeId={service.publicId}
              slug={service.slug}
              price={service.price}
              definition={definition}
              prefill={prefill}
              signedIn={Boolean(user)}
            />
          )}
        </Card>
      </main>
    </div>
  )
}
