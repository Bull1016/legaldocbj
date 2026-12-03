import "server-only"

import { unstable_rethrow } from "next/navigation"
import { ZodError } from "zod"
import { ActionError } from "@/lib/action-error"
import type { ActionResult } from "@/lib/action-result"
import { logger } from "@/lib/logger"

export { ActionError }

const UNIQUE_VIOLATION = "23505"

function isUniqueViolation(error: unknown) {
  let current: unknown = error
  for (let depth = 0; current && depth < 3; depth++) {
    if (typeof current === "object" && "code" in current && current.code === UNIQUE_VIOLATION) return true
    current = (current as { cause?: unknown }).cause
  }
  return false
}

/**
 * Exécute le corps d'une server action et convertit les erreurs attendues
 * (ActionError, validation Zod, contrainte d'unicité) en `{ ok: false, error }`.
 * Les erreurs inattendues sont journalisées et remplacées par un message générique.
 */
export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (error) {
    unstable_rethrow(error)
    if (error instanceof ActionError) return { ok: false, error: error.message }
    if (error instanceof ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "Données invalides" }
    }
    if (isUniqueViolation(error)) {
      return { ok: false, error: "Cette valeur est déjà utilisée." }
    }
    logger.error("Erreur inattendue dans une server action", { error })
    return { ok: false, error: "Une erreur inattendue est survenue. Réessayez plus tard." }
  }
}
