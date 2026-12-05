import Link from "next/link"
import { notFound } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { ArrowLeft } from "lucide-react"
import { TemplateEditor } from "@/components/template-editor"
import { adminGetCategories, adminGetTemplate } from "@/lib/admin-queries"
import { getAdminPageUser } from "@/lib/authz"

export const dynamic = "force-dynamic"

export default async function AdminTemplateEditPage({ params }: { params: Promise<{ id: string }> }) {
  await getAdminPageUser("/admin/modeles")
  const { id } = await params
  const categoriesPromise = adminGetCategories("legal_template") // en parallèle de la lecture du contenu
  let template = undefined
  if (id !== "nouveau") {
    const publicId = parsePublicId(id) ?? notFound()
    template = (await adminGetTemplate(publicId)) ?? notFound()
  }
  const categories = await categoriesPromise
  return (
    <div className="space-y-6">
      <Link href="/admin/modeles" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Modèles d&apos;actes
      </Link>
      <h2 className="font-serif text-3xl font-bold tracking-tight">{template ? template.title : "Nouveau modèle"}</h2>
      <TemplateEditor
        // UUID public en `id` : c'est lui que reçoit l'action d'enregistrement.
        template={template && { ...template, id: template.publicId }}
        categories={categories}
      />
    </div>
  )
}
