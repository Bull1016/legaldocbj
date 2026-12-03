import { expect, type Page } from "@playwright/test"
import { E2E_USERS } from "./users"

/** Attend que React ait hydraté la page (sinon une saisie peut être effacée). */
export async function waitForHydration(page: Page) {
  await page.waitForLoadState("networkidle")
}

export async function signIn(page: Page, who: keyof typeof E2E_USERS, next = "/dashboard") {
  const account = E2E_USERS[who]
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`)
  await waitForHydration(page)
  const email = page.getByLabel("Adresse e-mail")
  const password = page.getByLabel("Mot de passe", { exact: true })
  await email.fill(account.email)
  await password.fill(account.password)
  await expect(email).toHaveValue(account.email)
  await expect(password).toHaveValue(account.password)
  await page.getByRole("button", { name: "Se connecter" }).click()
  const target = new URL(next, "http://x").pathname
  await page.waitForURL((url) => url.pathname === target, { timeout: 30_000 })
}

/** Déconnexion côté navigateur : suppression des cookies de session. */
export async function signOut(page: Page) {
  await page.context().clearCookies()
}
