import "server-only"

import { and, asc, desc, eq, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { documentType, teamMember, testimonial } from "@/lib/db/schema"
import { requireAdmin } from "@/lib/authz"
import { presentTrustStats, type TrustStatsRaw } from "@/lib/trust-rules"

// Preuves de confiance (lot F3) : lectures publiques (publiés seulement) et du back-office.

/** Témoignages publiés, éventuellement limités à une démarche (id interne). */
export async function getPublishedTestimonials(options: { documentTypeId?: number; limit?: number } = {}) {
  const where = options.documentTypeId
    ? and(eq(testimonial.published, true), eq(testimonial.documentTypeId, options.documentTypeId))
    : eq(testimonial.published, true)
  return db
    .select({
      id: testimonial.publicId,
      authorName: testimonial.authorName,
      authorDetail: testimonial.authorDetail,
      content: testimonial.content,
      serviceName: documentType.name,
    })
    .from(testimonial)
    .leftJoin(documentType, eq(documentType.id, testimonial.documentTypeId))
    .where(where)
    .orderBy(asc(testimonial.sortOrder), desc(testimonial.createdAt))
    .limit(options.limit ?? 6)
}

export async function getPublishedTeam() {
  return db
    .select({
      id: teamMember.publicId,
      name: teamMember.name,
      title: teamMember.title,
      credentials: teamMember.credentials,
      bio: teamMember.bio,
    })
    .from(teamMember)
    .where(eq(teamMember.published, true))
    .orderBy(asc(teamMember.sortOrder), asc(teamMember.name))
}

/**
 * Indicateurs réels calculés en base : dossiers terminés et délai moyen entre le dossier
 * complet (premier événement `submitted`, sinon `awaiting_documents`) et la clôture (premier
 * événement `completed`). Les 12 derniers mois seulement pour le délai.
 */
export async function getTrustStatsRaw(): Promise<TrustStatsRaw> {
  const result = await db.execute<{ completed: number; measured: number; avg_days: string | null }>(sql`
    with done as (
      select
        r.id,
        (select min(e."createdAt") from request_event e where e."requestId" = r.id and e.type = 'completed') as done_at,
        coalesce(
          (select min(e."createdAt") from request_event e where e."requestId" = r.id and e.type = 'submitted'),
          (select min(e."createdAt") from request_event e where e."requestId" = r.id and e.type = 'awaiting_documents')
        ) as start_at
      from request r
      where r.status = 'completed'
    ),
    measured as (
      select extract(epoch from (done_at - start_at)) / 86400.0 as days
      from done
      where done_at is not null and start_at is not null and done_at >= start_at
        and done_at >= now() - interval '12 months'
    )
    select
      (select count(*) from done)::int as completed,
      (select count(*) from measured)::int as measured,
      (select avg(days) from measured)::text as avg_days
  `)
  const row = result.rows[0]
  return {
    completedCount: Number(row?.completed ?? 0),
    measuredCount: Number(row?.measured ?? 0),
    averageDays: row?.avg_days == null ? null : Number(row.avg_days),
  }
}

export async function getTrustStats() {
  return presentTrustStats(await getTrustStatsRaw())
}

// ---------------------------------------------------------------------------
// Back-office
// ---------------------------------------------------------------------------

export async function adminListTestimonials() {
  await requireAdmin()
  const rows = await db
    .select({
      id: testimonial.publicId,
      authorName: testimonial.authorName,
      authorDetail: testimonial.authorDetail,
      content: testimonial.content,
      documentTypeId: documentType.publicId,
      consentAt: testimonial.consentAt,
      consentProof: testimonial.consentProof,
      published: testimonial.published,
      sortOrder: testimonial.sortOrder,
    })
    .from(testimonial)
    .leftJoin(documentType, eq(documentType.id, testimonial.documentTypeId))
    .orderBy(asc(testimonial.sortOrder), desc(testimonial.createdAt))
  return rows.map((row) => ({ ...row, consentAt: row.consentAt.toISOString().slice(0, 10) }))
}

export async function adminListTeamMembers() {
  await requireAdmin()
  return db
    .select({
      id: teamMember.publicId,
      name: teamMember.name,
      title: teamMember.title,
      credentials: teamMember.credentials,
      bio: teamMember.bio,
      published: teamMember.published,
      sortOrder: teamMember.sortOrder,
    })
    .from(teamMember)
    .orderBy(asc(teamMember.sortOrder), asc(teamMember.name))
}
