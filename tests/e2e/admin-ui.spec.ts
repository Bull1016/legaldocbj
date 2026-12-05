import { expect, test } from "@playwright/test"
import { signIn, signOut, waitForHydration } from "./helpers"

// Observations du test manuel, lot 0.

test("le menu du compte s'ouvre (back-office et espace client)", async ({ page }) => {
  await signIn(page, "admin", "/admin")
  await waitForHydration(page)
  await page.getByRole("button", { name: "Menu du compte" }).click()
  await expect(page.getByRole("menuitem", { name: "Sécurité du compte" })).toBeVisible()

  await signOut(page)
  await signIn(page, "client", "/dashboard")
  await waitForHydration(page)
  await page.getByRole("button", { name: "Menu du compte" }).click()
  await expect(page.getByRole("menuitem", { name: "Se déconnecter" })).toBeVisible()
})

test("une démarche créée apparaît dans la liste sans recharger la page", async ({ page }) => {
  await signIn(page, "admin", "/admin/demarches")
  await waitForHydration(page)
  const name = `Démarche E2E ${Date.now()}`
  await page.getByRole("button", { name: "Nouvelle démarche" }).click()
  await page.getByLabel("Nom de la démarche").fill(name)
  await page.getByRole("button", { name: "Sauvegarder" }).click()
  await expect(page.getByRole("cell", { name: new RegExp(name) })).toBeVisible()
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
