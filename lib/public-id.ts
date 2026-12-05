import { z } from "zod"

// Identifiants publics (colonne `publicId`, UUID) : seuls exposés dans les URL et reçus par les actions.
// L'id interne (serial) reste côté serveur : clés étrangères, journal d'audit.

export const publicIdSchema = z.uuid({ error: "Identifiant invalide" })

/** Paramètre de route → UUID valide, ou null (la page appelle alors notFound()). */
export function parsePublicId(value: string): string | null {
  const result = publicIdSchema.safeParse(value)
  return result.success ? result.data : null
}
