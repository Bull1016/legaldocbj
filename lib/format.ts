/**
 * Formatage des dates pour l'affichage, à l'heure du Bénin.
 *
 * Pur, partagé client/serveur. Les pages sont rendues sur un serveur en UTC : sans fuseau
 * explicite, une action faite entre 0 h et 1 h à Porto-Novo s'afficherait à la date de la
 * veille, et le rendu client (fuseau du navigateur) pourrait différer du rendu serveur.
 */

export const APP_TIME_ZONE = "Africa/Porto-Novo"

type DateInput = Date | string | number | null | undefined

const dateFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: APP_TIME_ZONE, dateStyle: "short" })
const longDateFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: APP_TIME_ZONE, dateStyle: "long" })
const timeFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit" })
const dateTimeFormatter = new Intl.DateTimeFormat("fr-FR", {
  timeZone: APP_TIME_ZONE,
  dateStyle: "short",
  timeStyle: "short",
})

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === "") return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function format(formatter: Intl.DateTimeFormat, value: DateInput): string {
  const date = toDate(value)
  return date ? formatter.format(date) : ""
}

/** « 11/12/2026 » (chaîne vide si la date est absente ou invalide). */
export function formatDate(value: DateInput): string {
  return format(dateFormatter, value)
}

/** « 11 décembre 2026 ». */
export function formatLongDate(value: DateInput): string {
  return format(longDateFormatter, value)
}

/** « 14:05 ». */
export function formatTime(value: DateInput): string {
  return format(timeFormatter, value)
}

/** « 11/12/2026 14:05 ». */
export function formatDateTime(value: DateInput): string {
  return format(dateTimeFormatter, value)
}
