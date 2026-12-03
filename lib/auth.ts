import { betterAuth } from "better-auth"
import { twoFactor } from "better-auth/plugins"
import { pool } from "@/lib/db"
import { sendEmail } from "@/lib/email"
import { escapeHtml } from "@/lib/html"

const vercelUrl = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined
const vercelProductionUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : undefined

function emailLayout(title: string, body: string) {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#141a29">
<h2 style="font-size:20px">${title}</h2>${body}
<p style="color:#6b7280;font-size:12px;margin-top:32px">LegalDoc BJ — si vous n'êtes pas à l'origine de cette demande, ignorez ce message.</p></div>`
}

function actionLink(url: string, label: string) {
  return `<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${label}</a></p>
<p style="font-size:12px;color:#6b7280">Ou copiez ce lien : ${escapeHtml(url)}</p>`
}

export const auth = betterAuth({
  appName: "LegalDoc BJ",
  plugins: [twoFactor({ issuer: "LegalDoc BJ" })],
  database: pool,
  baseURL: process.env.BETTER_AUTH_URL ?? vercelProductionUrl ?? vercelUrl,
  trustedOrigins: [
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    vercelUrl,
    vercelProductionUrl,
  ].filter((origin): origin is string => Boolean(origin)),
  user: {
    additionalFields: {
      // input: false → impossible de choisir son rôle à l'inscription.
      role: { type: "string", required: false, defaultValue: "client", input: false },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Réinitialisation de votre mot de passe LegalDoc BJ",
        html: emailLayout(
          "Réinitialiser votre mot de passe",
          `<p>Bonjour ${escapeHtml(user.name)},</p><p>Ce lien est valable une heure.</p>${actionLink(url, "Choisir un nouveau mot de passe")}`
        ),
      })
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    // Les comptes existants non vérifiés reçoivent un lien à leur prochaine connexion.
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Confirmez votre adresse e-mail LegalDoc BJ",
        html: emailLayout(
          "Confirmez votre adresse e-mail",
          `<p>Bonjour ${escapeHtml(user.name)},</p><p>Confirmez votre adresse pour activer votre compte.</p>${actionLink(url, "Confirmer mon adresse")}`
        ),
      })
    },
  },
  // Compteurs en base : en serverless, un stockage mémoire est propre à chaque instance.
  // Actif en production par défaut.
  rateLimit: {
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 300, max: 5 },
      "/request-password-reset": { window: 300, max: 3 },
      "/send-verification-email": { window: 300, max: 3 },
      "/two-factor/verify-totp": { window: 60, max: 5 },
      "/two-factor/verify-backup-code": { window: 60, max: 5 },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 1 day
  },
})
