import { expect, test } from "@playwright/test"
import { signIn, signOut, waitForHydration } from "./helpers"

// Messagerie (A3) : le client écrit sur sa demande, le personnel voit le non-lu et répond,
// le client voit la réponse et son compteur s'efface à la lecture.
test("échange de messages entre le client et le personnel", async ({ page }) => {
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

  await waitForHydration(page)
  await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible()
  await page.getByLabel("Votre message").fill("Bonjour, quel est le délai habituel ?")
  await page.getByRole("button", { name: "Envoyer" }).click()
  await expect(page.getByText("Message envoyé")).toBeVisible()
  await expect(page.getByText("Bonjour, quel est le délai habituel ?")).toBeVisible()

  await signOut(page)
  await signIn(page, "admin", "/admin/messages")
  await expect(page.getByRole("heading", { name: "Messages clients" })).toBeVisible()
  await expect(page.getByText("1 non lu", { exact: true })).toBeVisible()
  await page.goto(`/admin/demandes/${requestId}`)
  await waitForHydration(page)
  await expect(page.getByText("Bonjour, quel est le délai habituel ?")).toBeVisible()
  await page.getByLabel("Votre message").fill("Comptez 72 heures ouvrées.")
  await page.getByRole("button", { name: "Envoyer" }).click()
  await expect(page.getByText("Message envoyé")).toBeVisible()

  await signOut(page)
  await signIn(page, "client", "/dashboard/messages")
  await expect(page.getByText("1 non lu", { exact: true })).toBeVisible()
  await page.goto(requestUrl)
  await expect(page.getByText("Comptez 72 heures ouvrées.")).toBeVisible()
  // Lu à l'ouverture : la page rafraîchie, la pastille de la navigation disparaît.
  await expect(page.getByRole("link", { name: /^Messages \d+ non lus/ })).toHaveCount(0)
  await page.goto("/dashboard/messages")
  await expect(page.getByText("1 non lu", { exact: true })).toHaveCount(0)
})
