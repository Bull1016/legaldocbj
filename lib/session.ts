import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { user } from "@/lib/db/schema"
import { and, eq, lte } from "drizzle-orm"
import { headers } from "next/headers"
import { cache } from "react"
import { ActionError } from "@/lib/action-error"

export type SessionUser = {
  id: string
  name: string
  email: string
  role: string
  twoFactorEnabled: boolean
}

// Returns the current session user (with the freshest role from the DB) or null.
// Mémoïsée par requête : le layout et la page partagent la même lecture.
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return null

  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      twoFactorEnabled: user.twoFactorEnabled,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1)

  const dbUser = rows[0]
  if (!dbUser) return null

  const activityRefreshCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000)
  if (dbUser.updatedAt <= activityRefreshCutoff) {
    await db
      .update(user)
      .set({ updatedAt: new Date() })
      .where(and(eq(user.id, dbUser.id), lte(user.updatedAt, activityRefreshCutoff)))
  }

  return {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    role: dbUser.role,
    twoFactorEnabled: dbUser.twoFactorEnabled,
  }
})

// Throws if not authenticated. Use inside server actions.
export async function requireUser(): Promise<SessionUser> {
  const u = await getSessionUser()
  if (!u) throw new ActionError("Vous devez être connecté")
  return u
}
