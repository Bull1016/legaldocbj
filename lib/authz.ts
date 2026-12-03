import "server-only"

import { ActionError } from "@/lib/action-error"
import { isAdmin, isStaff } from "@/lib/roles"
import { redirect } from "next/navigation"
import { getSessionUser, requireUser, type SessionUser } from "@/lib/session"

/**
 * La 2FA est obligatoire pour le personnel. Elle ne peut être rendue facultative
 * qu'en développement local, avec STAFF_2FA_OPTIONAL=true.
 */
export function staffNeedsTwoFactor(user: Pick<SessionUser, "role" | "twoFactorEnabled">) {
  const optional = process.env.NODE_ENV !== "production" && process.env.STAFF_2FA_OPTIONAL === "true"
  return isStaff(user.role) && !user.twoFactorEnabled && !optional
}

/** Agent ou admin, avec 2FA activée. À appeler en tête de chaque action du back-office. */
export async function requireStaff() {
  const me = await requireUser()
  if (!isStaff(me.role)) throw new ActionError("Accès interdit : vous devez être membre du personnel")
  if (staffNeedsTwoFactor(me)) {
    throw new ActionError("Activez la vérification en deux étapes pour accéder au back-office")
  }
  return me
}

export async function requireAdmin() {
  const me = await requireStaff()
  if (!isAdmin(me.role)) throw new ActionError("Accès interdit : vous devez être administrateur")
  return me
}

// Variantes pour les pages : redirigent au lieu de lever une exception.

export async function getStaffPageUser(next = "/admin") {
  const me = await getSessionUser()
  if (!me) redirect(`/sign-in?next=${encodeURIComponent(next)}`)
  if (!isStaff(me.role)) redirect("/dashboard")
  if (staffNeedsTwoFactor(me)) redirect("/compte/securite?obligatoire=1")
  return me
}

export async function getAdminPageUser(next = "/admin") {
  const me = await getStaffPageUser(next)
  if (!isAdmin(me.role)) redirect("/admin")
  return me
}
