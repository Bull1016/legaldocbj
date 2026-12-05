import { expect, test, type Page } from "@playwright/test"
import { signIn, signOut, waitForHydration } from "./helpers"

// Observations du test manuel, lot 0.

/** Ouvre le menu du compte. Sur un serveur de dev encore froid, un clic avant l'hydratation est perdu : on réessaie. */
async function openAccountMenu(page: Page, expectedItem: string) {
  await expect(async () => {
    await page.getByRole("button", { name: "Menu du compte" }).click()
    await expect(page.getByRole("menuitem", { name: expectedItem })).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
}

test("le menu du compte s'ouvre (back-office et espace client)", async ({ page }) => {
  await signIn(page, "admin", "/admin")
  await waitForHydration(page)
  await openAccountMenu(page, "Sécurité du compte")

  await signOut(page)
  await signIn(page, "client", "/dashboard")
  await waitForHydration(page)
  await openAccountMenu(page, "Se déconnecter")
})

test("une démarche créée apparaît dans la liste sans recharger la page", async ({ page }) => {
  await signIn(page, "admin", "/admin/demarches")
  await waitForHydration(page)
  const name = `Démarche E2E ${Date.now()}`
  await page.getByRole("button", { name: "Nouvelle démarche" }).click()
  await page.getByLabel("Nom de la démarche").fill(name)
  await page.getByRole("button", { name: "Sauvegarder" }).click()
  // Le nom apparaît aussi dans les libellés de l'interrupteur et du menu d'actions : on cible le texte exact.
  await expect(page.getByText(name, { exact: true })).toBeVisible()
})

test("le journal d'audit se filtre sans bouton", async ({ page }) => {
  await signIn(page, "admin", "/admin/journal")
  await waitForHydration(page)
  await expect(page.getByRole("button", { name: "Filtrer" })).toHaveCount(0)
  await expect(page.getByRole("columnheader", { name: "Cible" })).toHaveCount(0)
  await page.getByLabel("Recherche").fill("aucun-resultat-e2e")
  await expect(page).toHaveURL(/\/admin\/journal\?q=aucun-resultat-e2e$/)
  await expect(page.getByText("Aucune entrée")).toBeVisible()
})
