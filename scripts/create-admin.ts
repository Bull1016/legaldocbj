import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { db, pool } from "@/lib/db"
import { user } from "@/lib/db/schema"
import { createAuditLog } from "@/lib/audit"

// Crée (ou promeut) le premier administrateur.
// Usage : pnpm admin:create [email] [motDePasse] [nom]
// À défaut d'arguments, lit ADMIN_MAIL / ADMIN_PASS / ADMIN_NAME dans .env.
async function main() {
  const [argEmail, argPassword, argName] = process.argv.slice(2)
  const email = (argEmail ?? process.env.ADMIN_MAIL)?.trim().toLowerCase()
  const password = argPassword ?? process.env.ADMIN_PASS
  const name = argName ?? process.env.ADMIN_NAME ?? "Administrateur"

  if (!email) throw new Error("E-mail manquant (argument ou ADMIN_MAIL)")

  let [existing] = await db.select({ id: user.id, role: user.role }).from(user).where(eq(user.email, email))

  if (!existing) {
    if (!password || password.length < 12) {
      throw new Error("Mot de passe manquant ou trop court (12 caractères minimum)")
    }
    if (password === "mot_de_passe_par_defaut_admin") {
      throw new Error("Remplacez la valeur d'exemple de ADMIN_PASS")
    }
    await auth.api.signUpEmail({ body: { email, password, name } })
    ;[existing] = await db.select({ id: user.id, role: user.role }).from(user).where(eq(user.email, email))
    if (!existing) throw new Error("La création du compte a échoué")
    console.log(`Compte créé : ${email}`)
  }

  if (existing.role === "admin") {
    console.log(`${email} est déjà administrateur.`)
    return
  }

  await db.update(user).set({ role: "admin", updatedAt: new Date() }).where(eq(user.id, existing.id))
  await createAuditLog({
    actorId: "system",
    actorName: "scripts/create-admin",
    actorRole: "system",
    action: "USER_ROLE_CHANGED",
    entityType: "user",
    entityId: existing.id,
    details: { from: existing.role, to: "admin" },
  })
  console.log(`${email} est maintenant administrateur.`)
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(() => pool.end())
