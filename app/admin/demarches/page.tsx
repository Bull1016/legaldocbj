import { getAdminPageUser } from "@/lib/authz"
import { adminGetDocumentTypes } from "@/lib/admin-queries"
import { DemarchesManager } from "@/components/demarches-manager"

export const dynamic = "force-dynamic"

export default async function AdminDemarchesPage() {
  await getAdminPageUser()
  const demarches = await adminGetDocumentTypes()

  return <DemarchesManager initialDemarches={demarches} />
}
