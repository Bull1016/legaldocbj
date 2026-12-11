import { getStaffPageUser } from "@/lib/authz"
import Link from "next/link"
import { notFound } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { ArrowLeft, FileText, User, Mail, Calendar, HelpCircle, Receipt } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { StatusBadge } from "@/components/status-badge"
import { PriorityBadge } from "@/components/priority-badge"
import { formatPrice } from "@/lib/status"
import { adminGetRequestActs, adminGetRequestDetail } from "@/lib/admin-queries"
import { RequestActsAdmin } from "@/components/request-acts-admin"
import { isAdmin } from "@/lib/roles"
import { loadFormDefinition } from "@/lib/questionnaire"
import { RequestAnswersView } from "@/components/request-answers-view"
import { RequestAdminControls } from "@/components/request-admin-controls"
import { RequestDeliverablesAdmin } from "@/components/request-deliverables-admin"
import { RequestMessages } from "@/components/request-messages"
import { canMessageOnStatus } from "@/lib/messages"
import { PricingBreakdown } from "@/components/pricing-breakdown"

export const dynamic = "force-dynamic"

export default async function AdminRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const me = await getStaffPageUser()
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  const detail = await adminGetRequestDetail(publicId)
  if (!detail) notFound()

  const { request: req, documentType, client, values, events, assignees, deliverables, invoices, messages, clientPlan } = detail
  // Archivés compris : les anciennes demandes gardent leurs libellés.
  const [definition, { acts, activeLinks }] = await Promise.all([
    loadFormDefinition(req.documentTypeId, { activeOnly: false }),
    adminGetRequestActs(req.id, req.documentTypeId),
  ])

  return (
    <div className="space-y-6">
      {/* Retour et en-tête */}
      <div className="flex flex-col gap-2">
        <Link
          href="/admin/demandes"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground w-fit"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour aux demandes
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4 mt-2">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Détails de la demande
            </span>
            <h2 className="font-serif text-2xl font-bold text-foreground mt-1">
              {documentType?.name ?? "Démarche"}
            </h2>
            <p className="text-sm text-muted-foreground font-mono mt-1">
              Référence : {req.reference} · Créée le {new Date(req.createdAt).toLocaleDateString("fr-FR")} à {new Date(req.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {req.totalAmount > 0 && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  req.paymentStatus === "paid" ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
                }`}
              >
                {req.paymentStatus === "paid" ? "Payée" : req.paymentStatus === "pending" ? "Paiement en cours" : "Non payée"}
              </span>
            )}
            <StatusBadge status={req.status} />
          </div>
        </div>
        {invoices.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Reçus de paiement">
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
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Colonne de gauche : Informations soumises & Client */}
        <div className="lg:col-span-2 space-y-6">
          {req.pricing && (
            <Card className="p-6">
              <h3 className="font-serif text-lg font-semibold flex items-center gap-2">
                <Receipt className="h-5 w-5 text-primary" aria-hidden="true" /> Formule et montant
              </h3>
              <Separator className="my-4" />
              <PricingBreakdown snapshot={req.pricing} total={req.totalAmount} />
              {req.feesAmount > 0 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Frais légaux encaissés pour le compte du client : {formatPrice(req.feesAmount)} à reverser.
                </p>
              )}
            </Card>
          )}

          {/* Fiche Client */}
          <Card className="p-6">
            <h3 className="font-serif text-lg font-semibold flex items-center gap-2">
              <User className="h-5 w-5 text-primary" /> Informations du Client
            </h3>
            <Separator className="my-4" />
            {client ? (
              <div className="grid gap-4 sm:grid-cols-2 text-sm">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Nom complet</p>
                  <p className="font-medium text-foreground mt-0.5">{client.name}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Adresse e-mail</p>
                  <a href={`mailto:${client.email}`} className="font-medium text-primary underline mt-0.5 inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5" /> {client.email}
                  </a>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Abonnement</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-foreground">
                    {clientPlan ? clientPlan.name : "Aucun abonnement actif"}
                    {clientPlan?.priority && <PriorityBadge />}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Rôle utilisateur</p>
                  <p className="capitalize text-foreground mt-0.5">{client.role}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Inscrit le</p>
                  <p className="text-foreground mt-0.5">{new Date(client.createdAt).toLocaleDateString("fr-FR")}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Données client introuvables.</p>
            )}
          </Card>

          <RequestMessages
            requestId={req.publicId}
            viewer="staff"
            messages={messages}
            canSend={canMessageOnStatus(req.status)}
            closedReason="Brouillon du client : la messagerie s'ouvre à la soumission."
          />

          {/* Formulaire soumis */}
          <Card className="p-6">
            <h3 className="font-serif text-lg font-semibold flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" /> Données et pièces fournies
            </h3>
            <Separator className="my-4" />
            <RequestAnswersView
              definition={definition}
              values={values}
              emptyText="Aucune donnée n'a été fournie pour cette demande."
            />
          </Card>

          <RequestActsAdmin
            requestId={req.publicId}
            documentTypeId={documentType?.publicId ?? ""}
            acts={acts}
            activeLinks={activeLinks}
            canGenerate={!["draft", "rejected"].includes(req.status)}
            canPublish={["submitted", "in_review", "need_info", "completed"].includes(req.status)}
            isAdmin={isAdmin(me.role)}
          />
        </div>

        {/* Colonne de droite : Contrôles Admin & Historique */}
        <div className="space-y-6">
          {/* Contrôles interactifs */}
          <RequestAdminControls
            requestId={req.publicId}
            currentStatus={req.status}
            currentAssigneeId={req.assignedTo}
            assignees={assignees}
            deliverableCount={deliverables.filter((d) => !d.archivedAt).length}
          />

          <RequestDeliverablesAdmin
            requestId={req.publicId}
            canUpload={req.status !== "draft" && req.status !== "rejected"}
            deliverables={deliverables}
          />


          {/* Journal des événements (Historique) */}
          <Card className="p-6">
            <h3 className="font-serif text-lg font-semibold flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" /> Historique d&apos;activité
            </h3>
            <Separator className="my-4" />
            {events.length === 0 ? (
              <p className="text-xs text-muted-foreground">Aucun événement enregistré.</p>
            ) : (
              <ol className="relative border-l border-border ml-2 space-y-4">
                {events.map((e) => (
                  <li key={e.id} className="mb-4 ml-4">
                    <div className="absolute w-2.5 h-2.5 bg-primary rounded-full -left-[5.5px] mt-1.5 border border-white" />
                    <time className="mb-1 text-[10px] font-normal leading-none text-muted-foreground block">
                      {new Date(e.createdAt).toLocaleString("fr-FR")}
                    </time>
                    <p className="text-sm font-semibold text-foreground">
                      {e.message ?? e.type}
                    </p>
                    {e.actorName && (
                      <span className="text-xs text-muted-foreground block mt-0.5">
                        Par : {e.actorName}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
