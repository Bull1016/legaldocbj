import { getAdminPageUser } from "@/lib/authz"
import { adminGetCategories, adminGetDocumentTypes } from "@/lib/admin-queries"
import { DemarchesManager } from "@/components/demarches-manager"

export const dynamic = "force-dynamic"

export default async function AdminDemarchesPage() {
  await getAdminPageUser()
  const [demarches, categories] = await Promise.all([adminGetDocumentTypes(), adminGetCategories("document_type")])

  return <DemarchesManager demarches={demarches} categories={categories} />
}
