import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { ArrowLeft, FileCheck2, FileText, Download, Receipt } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { StatusBadge } from "@/components/status-badge"
import { SubmitDraftButton } from "@/components/submit-draft-button"
import { buttonVariants } from "@/components/ui/button"
import { formatPrice } from "@/lib/status"
import { getSessionUser } from "@/lib/session"
import { getMyRequestDetail } from "@/lib/queries"
import { formatFileSize } from "@/lib/utils"
import { RequestMessages } from "@/components/request-messages"
import { RequestAnswersView } from "@/components/request-answers-view"
import { canMessageOnStatus } from "@/lib/messages"
import { PricingBreakdown } from "@/components/pricing-breakdown"


export default async function RequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard")
  const detail = await getMyRequestDetail(publicId)
  if (!detail) notFound()

  const { request: req, documentType, values, events, definition, deliverables, invoices, messages } = detail
  const canSubmit = req.status === "draft" || req.status === "need_info"
  // Total figé sur la demande (formule, options, frais légaux : lot D).
  const price = req.totalAmount
  const awaitingPayment = req.status === "draft" && price > 0 && req.paymentStatus !== "paid"

  return (
    <DashboardShell user={user} nav={clientNav} title={documentType?.name ?? "Demande"}>
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour aux demandes
      </Link>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold">{documentType?.name}</h2>
          <p className="text-sm text-muted-foreground">
            Référence {req.reference} · Créée le {new Date(req.createdAt).toLocaleDateString("fr-FR")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {price > 0 && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                req.paymentStatus === "paid"
                  ? "bg-success/15 text-success"
                  : req.paymentStatus === "pending"
                    ? "bg-warning/15 text-warning"
                    : "bg-muted text-muted-foreground"
              }`}
            >
              {req.paymentStatus === "paid"
                ? "Payée"
                : req.paymentStatus === "pending"
                  ? "Paiement en cours"
                  : `À payer : ${formatPrice(price)}`}
            </span>
          )}
          <StatusBadge status={req.status} />
        </div>
      </div>

      {invoices.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1" aria-label="Reçus de paiement">
          {invoices.map((inv) => (
            <li key={inv.id}>
              <a
                href={`/api/invoices/${inv.id}`}
                className="inline-flex items-center gap-1.5 text-sm text-primary underline underline-offset-2"
              >
                <Receipt className="h-4 w-4" aria-hidden="true" />
                Reçu {inv.number} ({formatPrice(inv.total)})
              </a>
            </li>
          ))}
        </ul>
      )}

      {req.status === "awaiting_documents" && (
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-3 border-warning/30 bg-warning/5 p-4">
          <div className="text-sm">
            <p className="font-semibold">Dernière étape : vos pièces justificatives</p>
            <p className="text-muted-foreground">
              Déposez les pièces demandées pour que nos juristes commencent le traitement de votre démarche.
            </p>
          </div>
          <Link href={`/dashboard/demandes/${req.publicId}/pieces`} className={buttonVariants({ size: "sm" })}>
            Déposer mes pièces
          </Link>
        </Card>
      )}

      {canSubmit && (
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-3 border-warning/30 bg-warning/5 p-4">
          <p className="text-sm">
            {req.status === "need_info"
              ? "Des informations complémentaires sont attendues : modifiez votre demande puis soumettez-la à nouveau."
              : awaitingPayment
                ? "Cette demande sera transmise à nos agents dès réception du paiement."
                : "Cette demande est un brouillon. Soumettez-la pour qu'elle soit traitée."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/dashboard/demandes/${req.publicId}/modifier`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Modifier
            </Link>
            <SubmitDraftButton
              requestId={req.publicId}
              label={awaitingPayment ? `Payer ${formatPrice(price)}` : "Soumettre la demande"}
            />
          </div>
        </Card>
      )}

      {(deliverables.length > 0 || req.status === "completed") && (
        <Card
          className={`mt-6 p-6 ${req.status === "completed" ? "border-success/40 bg-success/5" : ""}`}
          aria-labelledby="vos-documents"
        >
          <h3 id="vos-documents" className="font-serif text-lg font-semibold flex items-center gap-2">
            <FileCheck2 className="h-5 w-5 text-success" aria-hidden="true" /> Vos documents
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {req.status === "completed"
              ? deliverables.length > 0
                ? "Votre démarche est terminée. Téléchargez vos documents ci-dessous et conservez-en une copie."
                : "Votre démarche est terminée. Aucun document n'est à télécharger : consultez l'historique pour le détail."
              : "Documents déjà disponibles pour cette démarche."}
          </p>
          {deliverables.length > 0 && (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {deliverables.map((d) => (
                <li key={d.id}>
                  <a
                    href={`/api/documents/${d.id}`}
                    className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary"
                  >
                    <FileText className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{d.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {d.fileName} · {formatFileSize(d.size)} · {new Date(d.createdAt).toLocaleDateString("fr-FR")}
                      </span>
                    </span>
                    <Download className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="sr-only">Télécharger</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <div className="mt-6">
        <RequestMessages
          requestId={req.publicId}
          viewer="client"
          messages={messages}
          canSend={canMessageOnStatus(req.status)}
          closedReason="La messagerie s'ouvre dès que votre demande est soumise."
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <h3 className="font-serif text-lg font-semibold">Informations soumises</h3>
          <Separator className="my-4" />
          <RequestAnswersView
            definition={definition}
            values={values}
            emptyText="Aucune information n'a encore été renseignée."
          />
        </Card>

        <div className="flex flex-col gap-6">
        {req.pricing && (
          <Card className="p-6">
            <h3 className="font-serif text-lg font-semibold">Formule et montant</h3>
            <Separator className="my-4" />
            <PricingBreakdown snapshot={req.pricing} total={req.totalAmount} />
            {req.status === "draft" && req.paymentStatus !== "paid" && (
              <p className="mt-3 text-xs text-muted-foreground">
                Vous pouvez changer de formule ou d&apos;options en modifiant votre demande, jusqu&apos;au paiement.
              </p>
            )}
          </Card>
        )}
        <Card className="p-6">
          <h3 className="font-serif text-lg font-semibold">Historique</h3>
          <Separator className="my-4" />
          <ol className="space-y-4">
            {events.map((e) => (
              <li key={e.id} className="flex gap-3">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <div>
                  <p className="text-sm">{e.message ?? e.type}</p>
                  <p className="text-xs text-muted-foreground">
                    {e.actorName ? `${e.actorName} · ` : ""}
                    {new Date(e.createdAt).toLocaleString("fr-FR")}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
        </div>
      </div>
    </DashboardShell>
  )
}
