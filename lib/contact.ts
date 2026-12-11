// Contact de l'assistance (décision D8) : numéro WhatsApp et horaires, fournis par
// variables d'environnement publiques (lues au build, utilisables côté client).
// Tant que le numéro est vide ou invalide, aucun bouton WhatsApp n'est affiché.

/** Chiffres du numéro international (indicatif compris, sans « + »), ou null s'il est invalide. */
export function normalizeWhatsAppNumber(raw: string | undefined | null): string | null {
  if (!raw) return null
  const digits = raw.replace(/^\s*(\+|00)/, "").replace(/[\s().-]/g, "")
  return /^\d{8,15}$/.test(digits) ? digits : null
}

/**
 * Lien wa.me vers l'assistance. Le texte prérempli ne contient jamais de donnée
 * personnelle (seulement, au besoin, le nom public d'une démarche).
 */
export function whatsAppLink(number: string | null, topic?: string): string | null {
  if (!number) return null
  const text = topic
    ? `Bonjour, j'ai une question sur la démarche « ${topic} ».`
    : "Bonjour, j'ai une question sur LegalDoc BJ."
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export const WHATSAPP_NUMBER = normalizeWhatsAppNumber(process.env.NEXT_PUBLIC_WHATSAPP_NUMBER)

/** Horaires d'assistance affichés à côté du bouton (texte libre), ou null. */
export const SUPPORT_HOURS = process.env.NEXT_PUBLIC_SUPPORT_HOURS?.trim() || null
