import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { ArrowLeft } from "lucide-react"
import { Card } from "@/components/ui/card"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { RequestForm } from "@/components/request-form"
import { getMyRequestDetail } from "@/lib/queries"
import { getSessionUser } from "@/lib/session"

export default async function EditRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard")
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  const detail = await getMyRequestDetail(publicId)
  if (!detail) notFound()
  const { request: req, documentType, values, fields } = detail
  if (req.status !== "draft" && req.status !== "need_info") redirect(`/dashboard/demandes/${req.publicId}`)

  const activeFields = fields.filter((f) => !f.archived)
  const initialValues = Object.fromEntries(
    values.flatMap((v) => {
      const field = activeFields.find((f) => f.id === v.fieldId)
      return field && v.value ? [[field.fieldKey, v.value]] : []
    })
  )
  const initialFiles = Object.fromEntries(
    values.flatMap((v) => (v.fileUrl ? [[v.fieldId, { fileUrl: v.fileUrl, fileName: v.fileName }]] : []))
  )
  const price = documentType?.price ?? 0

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
      <Card className="mt-6 max-w-2xl p-6">
        <RequestForm
          userId={user.id}
          documentTypeId={documentType?.publicId ?? ""}
          requestId={req.publicId}
          fields={activeFields}
          initialValues={initialValues}
          initialFiles={initialFiles}
          price={price}
          needsPayment={req.status === "draft" && req.paymentStatus !== "paid"}
        />
      </Card>
    </DashboardShell>
  )
}
