import "server-only"

import { sendEmail } from "@/lib/email"
import { escapeHtml } from "@/lib/html"
import { logger } from "@/lib/logger"
import { formatPrice, STATUS_LABELS, type RequestStatus } from "@/lib/status"
import { formatDate } from "@/lib/format"

// E-mails transactionnels. Toujours appelés APRÈS la transaction SQL ;
// un échec d'envoi est journalisé sans faire échouer l'action.

function appUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3000"
  return `${base.replace(/\/$/, "")}${path}`
}

function layout(title: string, body: string, cta?: { href: string; label: string }) {
  const button = cta
    ? `<p><a href="${escapeHtml(cta.href)}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${escapeHtml(cta.label)}</a></p>`
    : ""
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#141a29">
<h2 style="font-size:20px">${escapeHtml(title)}</h2>${body}${button}
<p style="color:#6b7280;font-size:12px;margin-top:32px">LegalDoc BJ — e-mail automatique, merci de ne pas y répondre.</p></div>`
}

function paragraphs(text: string) {
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("")
}

async function safeSend(to: string, subject: string, html: string) {
  try {
    await sendEmail({ to, subject, html })
  } catch (error) {
    logger.error("Envoi d'e-mail impossible", { subject, error })
  }
}

export async function notifyRequestStatusChanged(input: {
  to: string
  name: string
  /** UUID public de la demande (lien de l'e-mail). */
  requestPublicId: string
  reference: string
  documentTypeName: string
  status: RequestStatus
  message?: string | null
}) {
  const label = STATUS_LABELS[input.status]
  const intro =
    input.status === "need_info"
      ? "Des informations complémentaires sont nécessaires pour poursuivre le traitement de votre demande. Vous pouvez la modifier depuis votre espace."
      : `Le statut de votre demande est désormais : « ${label} ».`
  await safeSend(
    input.to,
    `${label} — ${input.documentTypeName} (${input.reference})`,
    layout(
      `Votre demande ${input.reference}`,
      `<p>Bonjour ${escapeHtml(input.name)},</p><p>${escapeHtml(intro)}</p>${
        input.message ? `<p><strong>Message de l'agent :</strong></p>${paragraphs(input.message)}` : ""
      }`,
      { href: appUrl(`/dashboard/demandes/${input.requestPublicId}`), label: "Voir ma demande" }
    )
  )
}

export async function notifyPaymentConfirmed(input: {
  to: string
  reference: string
  amount: number
  path: string
  /** Pièces justificatives encore à déposer (statut « Pièces attendues »). */
  documentsRequired?: boolean
}) {
  const next = input.documentsRequired
    ? "<p><strong>Dernière étape :</strong> déposez vos pièces justificatives depuis votre espace pour que nos juristes commencent le traitement.</p>"
    : "<p>Merci de votre confiance !</p>"
  await safeSend(
    input.to,
    `Confirmation de votre paiement - Ref: ${input.reference}`,
    layout(
      "Paiement confirmé",
      `<p>Votre paiement de <strong>${escapeHtml(formatPrice(input.amount))}</strong> a bien été reçu.</p>${next}`,
      { href: appUrl(input.path), label: input.documentsRequired ? "Déposer mes pièces" : "Accéder à mon espace" }
    )
  )
}

/** Relance d'un brouillon non payé (J+1 puis J+3), avec lien de désinscription en un clic. */
export async function notifyDraftReminder(input: {
  to: string
  name: string
  requestPublicId: string
  reference: string
  documentTypeName: string
  /** 1 : première relance, 2 : dernière. */
  attempt: number
  /** Page de désinscription (lien du texte). */
  unsubscribeUrl: string
  /** Désinscription en un clic depuis la messagerie (RFC 8058, POST). */
  oneClickUrl: string
}) {
  const intro =
    input.attempt > 1
      ? `Votre demande « ${input.documentTypeName} » (${input.reference}) est toujours en attente. Vos réponses sont enregistrées : il ne reste qu'à la finaliser.`
      : `Vous avez commencé la démarche « ${input.documentTypeName} » (${input.reference}). Vos réponses sont enregistrées : reprenez là où vous vous étiez arrêté.`
  try {
    await sendEmail({
      to: input.to,
      subject: `Votre démarche vous attend — ${input.documentTypeName}`,
      html: layout(
        "Finalisez votre démarche",
        `<p>Bonjour ${escapeHtml(input.name)},</p><p>${escapeHtml(intro)}</p><p>Une question ? Répondez-nous depuis votre espace ou par WhatsApp.</p>
<p style="color:#6b7280;font-size:12px">Vous ne souhaitez plus recevoir ces rappels ? <a href="${escapeHtml(input.unsubscribeUrl)}">Se désinscrire</a>.</p>`,
        { href: appUrl(`/dashboard/demandes/${input.requestPublicId}`), label: "Reprendre ma démarche" }
      ),
      headers: {
        "List-Unsubscribe": `<${input.oneClickUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    })
  } catch (error) {
    logger.error("Envoi d'e-mail impossible", { subject: "relance brouillon", error })
  }
}

/** URL absolue de l'application (liens des e-mails). */
export function absoluteAppUrl(path: string) {
  return appUrl(path)
}

export async function notifyLegalAdviceAnswered(input: { to: string; name: string; advicePublicId: string; subject: string }) {
  await safeSend(
    input.to,
    `Réponse à votre question : ${input.subject}`,
    layout(
      "Un juriste vous a répondu",
      `<p>Bonjour ${escapeHtml(input.name)},</p><p>Votre question « ${escapeHtml(input.subject)} » a reçu une réponse.</p>`,
      { href: appUrl(`/dashboard/conseils/${input.advicePublicId}`), label: "Lire la réponse" }
    )
  )
}

export async function notifySubscriptionExpiring(input: { to: string; name: string; planName: string; endDate: Date }) {
  await safeSend(
    input.to,
    `Votre abonnement ${input.planName} arrive à échéance`,
    layout(
      "Renouvelez votre abonnement",
      `<p>Bonjour ${escapeHtml(input.name)},</p><p>Votre abonnement <strong>${escapeHtml(input.planName)}</strong> prend fin le ${escapeHtml(
        formatDate(input.endDate)
      )}. Renouvelez-le pour continuer à bénéficier de vos services.</p>`,
      { href: appUrl("/dashboard/abonnement"), label: "Renouveler" }
    )
  )
}

export async function notifyObligationDue(input: {
  to: string
  name: string
  companyName: string
  title: string
  dueDate: Date
}) {
  await safeSend(
    input.to,
    `Échéance proche : ${input.title}`,
    layout(
      "Rappel d'échéance",
      `<p>Bonjour ${escapeHtml(input.name)},</p><p>L'obligation « ${escapeHtml(input.title)} » de ${escapeHtml(
        input.companyName
      )} arrive à échéance le ${escapeHtml(input.dueDate.toLocaleDateString("fr-FR", { timeZone: "UTC" }))}.</p>`,
      { href: appUrl("/dashboard/entreprise"), label: "Voir mon calendrier" }
    )
  )
}

/**
 * Documents finaux disponibles : envoyé quand la demande passe « Terminée » avec des
 * documents, ou quand un document est ajouté à une demande déjà terminée.
 */
export async function notifyDeliverableAvailable(input: {
  to: string
  name: string
  /** UUID public de la demande (lien de l'e-mail). */
  requestPublicId: string
  reference: string
  documentTypeName: string
  /** Libellés des documents à annoncer. */
  labels: string[]
  message?: string | null
}) {
  const list = input.labels.map((label) => `<li>${escapeHtml(label)}</li>`).join("")
  const intro =
    input.labels.length > 1
      ? "Vos documents sont disponibles dans votre espace :"
      : "Votre document est disponible dans votre espace :"
  await safeSend(
    input.to,
    `Documents disponibles — ${input.documentTypeName} (${input.reference})`,
    layout(
      `Votre demande ${input.reference}`,
      `<p>Bonjour ${escapeHtml(input.name)},</p><p>${escapeHtml(intro)}</p><ul>${list}</ul>${
        input.message ? `<p><strong>Message de l'agent :</strong></p>${paragraphs(input.message)}` : ""
      }`,
      { href: appUrl(`/dashboard/demandes/${input.requestPublicId}`), label: "Télécharger mes documents" }
    )
  )
}

/**
 * Nouveau(x) message(s) sur une demande. Le contenu n'est jamais recopié dans l'e-mail :
 * le destinataire le lit dans son espace. Regroupé (au plus un toutes les 30 minutes par
 * demande et destinataire) par lib/messages.ts.
 */
export async function notifyNewRequestMessage(input: {
  to: string
  name: string
  reference: string
  documentTypeName: string
  unreadCount: number
  /** Chemin de la demande dans l'espace du destinataire. */
  path: string
}) {
  const what =
    input.unreadCount > 1 ? `${input.unreadCount} nouveaux messages` : "un nouveau message"
  await safeSend(
    input.to,
    `Nouveau message — ${input.documentTypeName} (${input.reference})`,
    layout(
      `Votre demande ${input.reference}`,
      `<p>Bonjour ${escapeHtml(input.name)},</p><p>Vous avez ${escapeHtml(what)} concernant la demande « ${escapeHtml(
        input.documentTypeName
      )} » (${escapeHtml(input.reference)}).</p><p>Pour des raisons de confidentialité, le contenu n'est pas recopié dans cet e-mail.</p>`,
      { href: appUrl(input.path), label: "Lire et répondre" }
    )
  )
}

/** Lien de confirmation de la suppression du compte (lot H), valable une heure. */
export async function notifyAccountDeletionConfirmation(input: { to: string; name: string; token: string }) {
  await safeSend(
    input.to,
    "Confirmez la suppression de votre compte LegalDoc BJ",
    layout(
      "Confirmer la suppression de votre compte",
      `<p>Bonjour ${escapeHtml(input.name)},</p><p>Vous avez demandé la suppression de votre compte. Ce lien est valable une heure. La suppression est définitive : vos pièces, messages et questions seront effacés ; les reçus de paiement sont conservés 10 ans (obligation comptable).</p><p>Si vous n'êtes pas à l'origine de cette demande, ignorez ce message et changez votre mot de passe.</p>`,
      { href: appUrl(`/compte/suppression?jeton=${encodeURIComponent(input.token)}`), label: "Confirmer la suppression" }
    )
  )
}

/** Confirmation envoyée à l'ancienne adresse une fois le compte supprimé. */
export async function notifyAccountDeleted(input: { to: string; name: string }) {
  await safeSend(
    input.to,
    "Votre compte LegalDoc BJ a été supprimé",
    layout(
      "Compte supprimé",
      `<p>Bonjour ${escapeHtml(input.name)},</p><p>Votre compte a été supprimé et vos données personnelles anonymisées. Les reçus de paiement et, le cas échéant, les dossiers soumis à une obligation légale de conservation sont conservés pour la durée prévue par la loi.</p>`
    )
  )
}
