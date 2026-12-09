import { getStaffPageUser } from "@/lib/authz"
import Link from "next/link"
import { notFound } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { ArrowLeft, FileText, Download, User, Mail, Calendar, HelpCircle, Receipt } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { StatusBadge } from "@/components/status-badge"
import { formatPrice } from "@/lib/status"
import { adminGetRequestDetail, staffGetDocumentFields } from "@/lib/admin-queries"
import { RequestAdminControls } from "@/components/request-admin-controls"
import { RequestDeliverablesAdmin } from "@/components/request-deliverables-admin"
import { RequestMessages } from "@/components/request-messages"
import { canMessageOnStatus } from "@/lib/messages"

export const dynamic = "force-dynamic"

export default async function AdminRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await getStaffPageUser()
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  const detail = await adminGetRequestDetail(publicId)
  if (!detail) notFound()

  const { request: req, documentType, client, values, events, assignees, deliverables, invoices, messages } = detail
  const fields = await staffGetDocumentFields(req.documentTypeId)

  const getFieldLabel = (fieldId: number, key: string) =>
    fields.find((f) => f.id === fieldId)?.label ?? key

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
            {(documentType?.price ?? 0) > 0 && (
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
            {values.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune donnée n&apos;a été fournie pour cette demande.</p>
            ) : (
              <dl className="space-y-4">
                {values.map((v) => (
                  <div key={v.id} className="flex flex-col gap-1 border-b pb-3 last:border-b-0 last:pb-0">
                    <dt className="text-sm font-semibold text-foreground">
                      {getFieldLabel(v.fieldId, v.fieldKey)}
                    </dt>
                    <dd className="text-sm text-foreground mt-1">
                      {v.fileUrl ? (
                        <a
                          href={`/api/documents/${v.publicId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 text-primary hover:underline bg-primary/5 px-3 py-1.5 rounded border border-primary/10 w-fit"
                        >
                          <FileText className="h-4 w-4" aria-hidden="true" />
                          <span className="font-medium">{v.fileName ?? "Fichier joint"}</span>
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="bg-muted/50 px-3 py-2 rounded border border-border block whitespace-pre-wrap">
                          {v.value ?? "—"}
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>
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
