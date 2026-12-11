import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { ArrowLeft } from "lucide-react"
import { Card } from "@/components/ui/card"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { RequestWizard } from "@/components/request-wizard/request-wizard"
import { getMyRequestDetail } from "@/lib/queries"
import { getSessionUser } from "@/lib/session"
import { loadFormDefinition } from "@/lib/questionnaire"
import { answersFromStoredValues } from "@/lib/request-answers"
import { getPricingCatalog } from "@/lib/offers"
import { selectionFromSnapshot } from "@/lib/pricing"

export default async function EditRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard")
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  const detail = await getMyRequestDetail(publicId)
  if (!detail) notFound()
  const { request: req, documentType, values } = detail
  if (req.status === "awaiting_documents") redirect(`/dashboard/demandes/${req.publicId}/pieces`)
  if (req.status !== "draft" && req.status !== "need_info") redirect(`/dashboard/demandes/${req.publicId}`)

  // Formule modifiable tant que la demande est un brouillon non payé ; ensuite le montant est figé.
  const pricingEditable = req.status === "draft" && req.paymentStatus !== "paid"
  const [definition, pricing] = await Promise.all([
    loadFormDefinition(req.documentTypeId),
    pricingEditable ? getPricingCatalog(req.documentTypeId, { userId: user.id }) : undefined,
  ])
  const { answers, fileNames } = answersFromStoredValues(definition, values)

  return (
    <DashboardShell user={user} nav={clientNav} title="Modifier la demande">
      <Link
        href={`/dashboard/demandes/${req.publicId}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour à la demande
      </Link>
      <h2 className="mt-4 font-serif text-2xl font-semibold">{documentType?.name}</h2>
      <p className="text-sm text-muted-foreground">Référence {req.reference}</p>
      <Card className="mt-6 max-w-3xl p-6">
        <RequestWizard
          userId={user.id}
          documentTypeId={documentType?.publicId ?? ""}
          requestId={req.publicId}
          definition={definition}
          initialAnswers={answers}
          initialFileNames={fileNames}
          initialStepId={req.lastStepId}
          // « Infos requises » : le client relit tout et corrige l'étape concernée.
          startAtSummary={req.status === "need_info"}
          autosave={req.status === "draft"}
          price={req.totalAmount}
          pricing={pricing}
          initialSelection={selectionFromSnapshot(req.pricing)}
          needsPayment={pricingEditable}
          // Brouillon : le questionnaire seul (pièces après paiement) ; « Infos requises » : tout.
          phase={req.status === "draft" ? "questionnaire" : undefined}
        />
      </Card>
    </DashboardShell>
  )
}
