import { expect, test } from "@playwright/test"
import { signIn, signOut, waitForHydration } from "./helpers"

// Parcours critique : démarche payante → paiement → traitement agent → client prévenu.
test("démarche payante de bout en bout", async ({ page }) => {
  await signIn(page, "client", "/dashboard")

  await page.goto("/dashboard/nouvelle-demande?service=casier-judiciaire")
  await waitForHydration(page)
  await page.getByRole("button", { name: /Soumettre et payer/ }).click()

  // Paiement simulé (sandbox sans clé, développement uniquement).
  await expect(page).toHaveURL(/\/dashboard\/paiement\/PAY-.*simulated=true/)
  await waitForHydration(page)
  await page.getByRole("button", { name: /Simuler le paiement/ }).click()

  // Les liens portent l'UUID public de la demande, jamais l'id interne.
  await expect(page).toHaveURL(/\/dashboard\/demandes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  await expect(page.getByText("Payée", { exact: true })).toBeVisible()
  await expect(page.getByText("Paiement reçu, demande soumise")).toBeVisible()
  const requestUrl = new URL(page.url()).pathname

  // Reçu émis au paiement, téléchargeable en PDF et listé dans « Mes reçus ».
  const receiptLink = page.getByRole("link", { name: /Reçu LDB-\d{4}-\d{6}/ })
  await expect(receiptLink).toBeVisible()
  const receiptHref = await receiptLink.getAttribute("href")
  const receipt = await page.request.get(receiptHref!)
  expect(receipt.status()).toBe(200)
  expect(receipt.headers()["content-type"]).toBe("application/pdf")
  await page.goto("/dashboard/abonnement")
  await expect(page.getByRole("heading", { name: "Mes reçus" })).toBeVisible()
  await expect(page.getByRole("link", { name: /PDF du reçu LDB-/ }).first()).toBeVisible()
  const requestId = requestUrl.split("/").pop()

  await signOut(page)
  await signIn(page, "admin", `/admin/demandes/${requestId}`)
  await waitForHydration(page)
  await page.getByRole("combobox", { name: "Nouveau statut" }).click()
  await page.getByRole("option", { name: "Infos requises" }).click()
  await page.getByPlaceholder(/Vos documents sont conformes/).fill("Merci de préciser votre lieu de naissance.")
  await page.getByRole("button", { name: "Mettre à jour le statut" }).click()
  // Attendre la fin de l'action serveur : le message saisi est déjà visible dans le champ,
  // il ne prouve pas que le statut est enregistré.
  await expect(page.getByText("Statut mis à jour avec succès")).toBeVisible()
  await expect(page.getByText("Merci de préciser votre lieu de naissance.").first()).toBeVisible()

  await page.goto("/admin/journal")
  await expect(page.getByText("Statut de demande modifié").first()).toBeVisible()

  await signOut(page)
  await signIn(page, "client", requestUrl)
  await expect(page.getByText(/Des informations complémentaires sont attendues/)).toBeVisible()
  await page.getByRole("link", { name: "Modifier" }).click()
  await page.waitForURL(/\/modifier$/)
  await waitForHydration(page)
  // Déjà payée : pas de second paiement.
  await page.getByRole("button", { name: "Soumettre ma demande" }).click()
  await expect(page).toHaveURL(new RegExp(`${requestUrl}$`))
  await expect(page.getByText("Demande complétée et soumise à nouveau")).toBeVisible()
})
