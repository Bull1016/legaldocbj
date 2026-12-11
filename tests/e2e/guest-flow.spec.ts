import { expect, test, type Page } from "@playwright/test"
import { waitForHydration } from "./helpers"
import { E2E_USERS } from "./users"

// Parcours sans compte (lot C) : questionnaire en visiteur, connexion dans le parcours,
// paiement simulé, puis étape « Pièces à fournir » (statut « Pièces attendues »).
// Le dépôt réel des pièces (Vercel Blob) est couvert par tests/integration/documents-flow.test.ts.

async function fillSociete(page: Page) {
  await page.getByLabel(/Dénomination sociale/).fill("Kora Services")
  await page.getByLabel(/Montant du capital social/).fill("1 000 000")
  await page.getByLabel(/Adresse du siège social/).fill("Cotonou, Haie Vive")
  await page.getByLabel(/Activité principale/).fill("Conseil en informatique")
}

async function fillAssociate(page: Page) {
  await page.getByLabel(/Nom et prénoms/).fill("Awa Dossou")
  await page.getByLabel(/Date de naissance/).fill("1990-04-12")
  await page.getByLabel(/^Téléphone/).fill("01 97 12 34 56")
  await page.getByLabel("Numéraire").check()
  await page.getByLabel(/Montant de l'apport/).fill("1000000")
}

test("visiteur : questionnaire sans compte, connexion dans le parcours, paiement puis pièces attendues", async ({ page }) => {
  // Arrivée depuis le quiz : forme juridique préremplie.
  await page.goto("/services/creation-entreprise/commencer?forme=SARL")
  await waitForHydration(page)
  // Formule d'abord (lot D) : la formule recommandée convient.
  await expect(page.getByRole("heading", { name: "Choisissez votre formule" })).toBeVisible()
  await page.getByRole("button", { name: /Suivant/ }).click()
  await expect(page.getByRole("heading", { name: "La société" })).toBeVisible()
  await expect(page.getByRole("combobox", { name: /Forme juridique/ })).toContainText("SARL")
  // Aucune pièce jointe dans le questionnaire : elles sont demandées après le paiement.
  await expect(page.locator('input[type="file"]')).toHaveCount(0)

  await fillSociete(page)
  await page.getByRole("button", { name: /Suivant/ }).click()
  await expect(page.getByRole("heading", { name: "Les associés" })).toBeVisible()
  await fillAssociate(page)
  await page.getByRole("button", { name: /Suivant/ }).click()
  await expect(page.getByRole("heading", { name: "La gérance" })).toBeVisible()

  // Rechargement : les réponses sont conservées dans le navigateur.
  await page.reload()
  await waitForHydration(page)
  await expect(page.getByRole("heading", { name: "La gérance" })).toBeVisible()
  await page.getByRole("button", { name: /Précédent/ }).click()
  await expect(page.getByLabel(/Nom et prénoms/)).toHaveValue("Awa Dossou")
  await page.getByRole("button", { name: /Suivant/ }).click()

  await page.getByLabel("Oui").check()
  await page.getByRole("checkbox", { name: /Je certifie l'exactitude/ }).check()
  await page.getByRole("button", { name: /Suivant/ }).click()
  await expect(page.getByRole("heading", { name: "Récapitulatif" })).toBeVisible()
  await expect(page.getByRole("button", { name: /Enregistrer le brouillon/ })).toHaveCount(0)

  // Compte demandé seulement à la fin, sans quitter le parcours.
  await page.getByRole("button", { name: "Continuer : créer mon compte" }).click()
  await expect(page.getByRole("heading", { name: "Votre espace sécurisé" })).toBeVisible()
  await page.getByRole("tab", { name: "J'ai déjà un compte" }).click()
  await page.getByLabel("Adresse e-mail").fill(E2E_USERS.client.email)
  await page.getByLabel("Mot de passe", { exact: true }).fill(E2E_USERS.client.password)
  await page.getByRole("button", { name: "Se connecter" }).click()

  // Connecté : la demande est créée côté serveur (revalidation complète) puis payée.
  await page.getByRole("button", { name: /Valider et payer/ }).click()
  await expect(page).toHaveURL(/\/dashboard\/paiement\/PAY-.*simulated=true/)
  await waitForHydration(page)
  await page.getByRole("button", { name: /Simuler le paiement/ }).click()

  await expect(page).toHaveURL(/\/dashboard\/demandes\/[0-9a-f-]{36}$/)
  await expect(page.getByText("Pièces attendues").first()).toBeVisible()
  await expect(page.getByRole("cell", { name: "Awa Dossou" })).toBeVisible()
  await page.getByRole("link", { name: "Déposer mes pièces" }).click()

  // Étape « Pièces à fournir » : seule la pièce d'identité est demandée, et elle est exigée.
  await expect(page).toHaveURL(/\/dashboard\/demandes\/[0-9a-f-]{36}\/pieces$/)
  await waitForHydration(page)
  await expect(page.getByText(/Pièce d'identité/).first()).toBeVisible()
  await expect(page.getByLabel(/Dénomination sociale/)).toHaveCount(0)
  await page.getByRole("button", { name: /Suivant/ }).click()
  await expect(page.getByText(/« Pièce d'identité \(CIP \/ passeport\) » est obligatoire/)).toBeVisible()

  // L'état local a été effacé après la création de la demande.
  const stored = await page.evaluate(() => Object.keys(window.localStorage).filter((k) => k.startsWith("ldb:questionnaire:")))
  expect(stored).toHaveLength(0)
})

test("visiteur : création de compte dans le parcours, confirmation d'e-mail demandée", async ({ page }) => {
  await page.goto("/services/creation-entreprise/commencer")
  await waitForHydration(page)
  await page.locator("#offer-essentiel").check()
  await page.getByRole("button", { name: /Suivant/ }).click()
  await fillSociete(page)
  await page.getByRole("combobox", { name: /Forme juridique/ }).click()
  await page.getByRole("option", { name: "SUARL", exact: true }).click()
  await page.getByRole("button", { name: /Suivant/ }).click()
  await fillAssociate(page)
  await page.getByRole("button", { name: /Suivant/ }).click()
  await page.getByLabel("Oui").check()
  await page.getByRole("checkbox", { name: /Je certifie l'exactitude/ }).check()
  await page.getByRole("button", { name: /Suivant/ }).click()

  await page.getByRole("button", { name: "Continuer : créer mon compte" }).click()
  await page.getByLabel("Nom complet").fill("Visiteur E2E")
  await page.getByLabel("Adresse e-mail").fill(`visiteur-${Date.now()}@e2e.test`)
  await page.getByLabel("Mot de passe", { exact: true }).fill("visiteur-e2e-password")
  await page.getByRole("button", { name: "Créer mon compte", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Confirmez votre adresse e-mail" })).toBeVisible()

  // Les réponses restent dans le navigateur pour le retour depuis le lien de confirmation.
  await page.reload()
  await waitForHydration(page)
  await expect(page.getByRole("heading", { name: "Récapitulatif" })).toBeVisible()
  await expect(page.getByText("Kora Services")).toBeVisible()
  // La formule choisie est conservée avec les réponses.
  await expect(page.getByText("Honoraires – formule Essentiel")).toBeVisible()
})
