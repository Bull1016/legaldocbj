"use client"

import { createAuthClient } from "better-auth/react"
import { twoFactorClient } from "better-auth/client/plugins"

export const authClient = createAuthClient({
  plugins: [twoFactorClient()],
})

export const { signIn, signUp, signOut, useSession } = authClient

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Adresse e-mail ou mot de passe incorrect.",
  USER_ALREADY_EXISTS: "Un compte existe déjà avec cette adresse e-mail.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Un compte existe déjà avec cette adresse e-mail.",
  EMAIL_NOT_VERIFIED: "Votre adresse e-mail n'est pas encore confirmée. Un nouveau lien vient de vous être envoyé.",
  PASSWORD_TOO_SHORT: "Le mot de passe doit contenir au moins 10 caractères.",
  PASSWORD_TOO_LONG: "Le mot de passe est trop long.",
  INVALID_PASSWORD: "Mot de passe incorrect.",
  INVALID_TOKEN: "Ce lien est invalide ou a expiré.",
  INVALID_CODE: "Code de vérification invalide.",
  INVALID_TWO_FACTOR_COOKIE: "La session de vérification a expiré, reconnectez-vous.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Trop de tentatives, reconnectez-vous.",
}

/** Traduit une erreur Better Auth en message français. */
export function authErrorMessage(
  error: { code?: string; message?: string; status?: number } | null | undefined,
  fallback: string
) {
  if (!error) return fallback
  if (error.status === 429) return "Trop de tentatives. Patientez quelques minutes avant de réessayer."
  return (error.code && AUTH_ERROR_MESSAGES[error.code]) || fallback
}
