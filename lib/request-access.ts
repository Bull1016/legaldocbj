// Accès du personnel aux demandes (décision D9, lot H) : un admin voit tout ; un agent voit
// les demandes qui lui sont assignées et la file « non assignées » (pour en prendre une),
// jamais celles assignées à un autre agent. Toute lecture ou action du back-office sur une
// demande passe par ces fonctions.

import { eq, isNull, or, sql, type SQL } from "drizzle-orm"
import { request } from "@/lib/db/schema"
import { hasPermission, isStaff } from "@/lib/roles"

export type StaffViewer = { id: string; role: string }

/** Le membre du personnel voit-il toutes les demandes ? */
export function seesAllRequests(viewer: StaffViewer): boolean {
  return hasPermission(viewer.role, "requests.view.all")
}

/** Le membre du personnel peut-il voir et traiter cette demande ? */
export function canStaffAccessRequest(viewer: StaffViewer, req: { assignedTo: string | null }): boolean {
  if (!isStaff(viewer.role)) return false
  if (seesAllRequests(viewer)) return true
  if (!hasPermission(viewer.role, "requests.view.assigned")) return false
  return req.assignedTo === null || req.assignedTo === viewer.id
}

/** Condition SQL des demandes visibles (à combiner dans un `where`) ; `undefined` = toutes. */
export function staffRequestScope(viewer: StaffViewer): SQL | undefined {
  if (seesAllRequests(viewer)) return undefined
  if (!hasPermission(viewer.role, "requests.view.assigned")) return sql`false`
  return or(isNull(request.assignedTo), eq(request.assignedTo, viewer.id))
}

/**
 * Assignation possible ? Un admin assigne à qui il veut ; un agent prend une demande pour
 * lui-même ou la remet dans la file (jamais à un autre agent).
 */
export function canStaffAssign(viewer: StaffViewer, targetId: string | null): boolean {
  if (hasPermission(viewer.role, "requests.assign")) return true
  return targetId === null || targetId === viewer.id
}
