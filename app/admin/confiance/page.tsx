import { asc } from "drizzle-orm"
import { getAdminPageUser } from "@/lib/authz"
import { db } from "@/lib/db"
import { documentType } from "@/lib/db/schema"
import { adminListTeamMembers, adminListTestimonials } from "@/lib/trust"
import { TrustContentEditor } from "@/components/trust-content-editor"

export const dynamic = "force-dynamic"

/** Témoignages réels et équipe (lot F3). */
export default async function AdminTrustPage() {
  await getAdminPageUser()
  const [testimonials, team, services] = await Promise.all([
    adminListTestimonials(),
    adminListTeamMembers(),
    db.select({ id: documentType.publicId, name: documentType.name }).from(documentType).orderBy(asc(documentType.name)),
  ])

  return <TrustContentEditor testimonials={testimonials} team={team} services={services} />
}
