import { expect, test } from "@playwright/test"
import { signIn, signOut, waitForHydration } from "./helpers"

// Livraison (A1) : « Terminée » exige un document final ou une clôture « sans document » motivée,
// et le client voit le bloc « Vos documents ».
// Le dépôt réel d'un fichier passe par Vercel Blob (BLOB_READ_WRITE_TOKEN vide en E2E) :
// il est couvert par tests/integration/deliverables.test.ts.
test("terminer une demande exige un document ou un motif", async ({ page }) => {
  await signIn(page, "client", "/dashboard")
  await page.goto("/dashboard/nouvelle-demande?service=casier-judiciaire")
  await waitForHydration(page)
  await page.getByRole("button", { name: /Soumettre et payer/ }).click()
  await expect(page).toHaveURL(/\/dashboard\/paiement\/PAY-.*simulated=true/)
  await waitForHydration(page)
  await page.getByRole("button", { name: /Simuler le paiement/ }).click()
  await expect(page).toHaveURL(/\/dashboard\/demandes\/[0-9a-f-]{36}$/)
  const requestUrl = new URL(page.url()).pathname
  const requestId = requestUrl.split("/").pop()

  await signOut(page)
  await signIn(page, "admin", `/admin/demandes/${requestId}`)
  await waitForHydration(page)
  await expect(page.getByRole("heading", { name: "Documents à livrer" })).toBeVisible()
  await expect(page.getByText("Aucun document final déposé pour le moment.")).toBeVisible()

  // Soumise → En traitement.
  await page.getByRole("combobox", { name: "Nouveau statut" }).click()
  await page.getByRole("option", { name: "En traitement" }).click()
  await page.getByRole("button", { name: "Mettre à jour le statut" }).click()
  await expect(page.getByText("Statut mis à jour avec succès")).toBeVisible()

  // En traitement → Terminée : bloqué tant que « sans document » et le motif ne sont pas fournis.
  await page.getByRole("combobox", { name: "Nouveau statut" }).click()
  await page.getByRole("option", { name: "Terminée" }).click()
  const submit = page.getByRole("button", { name: "Mettre à jour le statut" })
  await expect(page.getByText(/Aucun document final n'a été déposé/)).toBeVisible()
  await expect(submit).toBeDisabled()
  await page.getByRole("switch").click()
  await page.getByLabel(/Motif de la clôture sans document/).fill("Casier remis en main propre au guichet.")
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(page.getByText("Statut mis à jour avec succès")).toBeVisible()
  await expect(page.getByText("Terminée sans document : Casier remis en main propre au guichet.")).toBeVisible()

  await signOut(page)
  await signIn(page, "client", requestUrl)
  await expect(page.getByRole("heading", { name: "Vos documents" })).toBeVisible()
  await expect(page.getByText(/Votre démarche est terminée\. Aucun document/)).toBeVisible()
})
