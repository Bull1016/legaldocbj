import { expect, test } from "@playwright/test"
import { signIn, waitForHydration } from "./helpers"

// Parcours du questionnaire à étapes : création de SARL à 2 associés (seed « creation-entreprise »).
test("création de SARL à deux associés, avec conditions et sauvegarde automatique", async ({ page }) => {
  await signIn(page, "client", "/dashboard")
  await page.goto("/dashboard/nouvelle-demande?service=creation-entreprise")
  await waitForHydration(page)

  // Étape 1 — La société
  await expect(page.getByRole("heading", { name: "La société" })).toBeVisible()
  await page.getByRole("button", { name: /Suivant/ }).click()
  await expect(page.getByText("Le champ « Dénomination sociale de la société » est obligatoire")).toBeVisible()

  await page.getByLabel(/Dénomination sociale/).fill("Kora Services")
  await page.getByRole("combobox", { name: /Forme juridique/ }).click()
  await page.getByRole("option", { name: "SARL", exact: true }).click()
  await page.getByLabel(/Montant du capital social/).fill("1 000 000")
  await page.getByLabel(/Adresse du siège social/).fill("Cotonou, Haie Vive")
  await page.getByLabel(/Activité principale/).fill("Conseil en informatique")
  await page.getByRole("button", { name: /Suivant/ }).click()

  // Sauvegarde automatique : le brouillon existe et l'URL permet de le reprendre.
  await expect(page).toHaveURL(/[?&]brouillon=[0-9a-f-]{36}/)
  const draftUrl = page.url()

  // Étape 2 — Les associés (bloc répétable)
  await expect(page.getByRole("heading", { name: "Les associés" })).toBeVisible()
  await page.getByRole("button", { name: "Ajouter : Associé 2" }).click()
  const names = page.getByLabel(/Nom et prénoms/)
  await names.nth(0).fill("Awa Dossou")
  await names.nth(1).fill("Koffi Agbo")
  await page.getByLabel(/Date de naissance/).nth(0).fill("1990-04-12")
  await page.getByLabel(/Date de naissance/).nth(1).fill("1985-11-03")
  await page.getByLabel(/^Téléphone/).nth(0).fill("01 97 12 34 56")
  await page.getByLabel(/^Téléphone/).nth(1).fill("12")
  await page.getByLabel("Numéraire").nth(0).check()
  await page.getByLabel("Nature").nth(1).check()
  // Apport en nature : la description apparaît pour le seul associé concerné.
  await expect(page.getByLabel(/Description du bien apporté/)).toHaveCount(1)
  await page.getByLabel(/Description du bien apporté/).fill("Un véhicule utilitaire")
  await page.getByLabel(/Montant de l'apport/).nth(0).fill("600000")
  await page.getByLabel(/Montant de l'apport/).nth(1).fill("400000")
  await page.getByRole("button", { name: /Suivant/ }).click()
  await expect(page.getByText(/numéro béninois attendu/)).toBeVisible()
  await page.getByLabel(/^Téléphone/).nth(1).fill("+229 01 66 00 11 22")
  await page.getByRole("button", { name: /Suivant/ }).click()

  // Reprise : recharger revient à l'étape atteinte avec les réponses enregistrées.
  await expect(page.getByRole("heading", { name: "La gérance" })).toBeVisible()
  await page.goto(draftUrl)
  await expect(page).toHaveURL(/\/dashboard\/demandes\/[0-9a-f-]{36}\/modifier$/)
  await waitForHydration(page)
  await expect(page.getByRole("heading", { name: "La gérance" })).toBeVisible()

  // Étape 3 — La gérance (champs conditionnels)
  await expect(page.getByLabel(/Nom et prénoms du gérant/)).toHaveCount(0)
  await page.getByLabel("Non").check()
  await page.getByLabel(/Nom et prénoms du gérant/).fill("Jean Houngbo")
  await page.getByLabel(/Téléphone du gérant/).fill("0161000000")
  await page.getByLabel(/Je certifie l'exactitude/).check()
  await page.getByRole("button", { name: /Suivant/ }).click()

  // Récapitulatif
  await expect(page.getByRole("heading", { name: "Récapitulatif" })).toBeVisible()
  await expect(page.getByText("Associé 2")).toBeVisible()
  await expect(page.getByText("+229 01 66 00 11 22")).toBeVisible()
  await page.getByRole("button", { name: /Soumettre et payer/ }).click()

  await expect(page).toHaveURL(/\/dashboard\/paiement\/PAY-.*simulated=true/)
  await waitForHydration(page)
  await page.getByRole("button", { name: /Simuler le paiement/ }).click()

  // Détail : réponses par étape, associés en tableau.
  await expect(page).toHaveURL(/\/dashboard\/demandes\/[0-9a-f-]{36}$/)
  await expect(page.getByRole("cell", { name: "Associé 2" })).toBeVisible()
  await expect(page.getByRole("cell", { name: "Koffi Agbo" })).toBeVisible()
  await expect(page.getByRole("cell", { name: "Un véhicule utilitaire" })).toBeVisible()
  await expect(page.getByText("Jean Houngbo")).toBeVisible()
})
