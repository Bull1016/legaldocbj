import { expect, test } from "@playwright/test"

// Lot F : catalogue par catégorie, page démarche riche, référencement.

test("le visiteur va de l'accueil au questionnaire par le catalogue", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("entreprise")
  await page.getByRole("link", { name: /Modifier une société/ }).click()
  await expect(page).toHaveURL(/\/services#modifier$/)
  await expect(page.getByRole("heading", { name: "Modifier une société" })).toBeVisible()

  await page.getByRole("link", { name: /Changement de gérant/ }).click()
  await expect(page).toHaveURL(/\/services\/changement-gerant$/)
  await expect(page.getByRole("heading", { level: 1, name: "Changement de gérant" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Ce qui est inclus" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Comment ça se passe" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Questions fréquentes" })).toBeVisible()

  await page.getByRole("link", { name: "Commencer", exact: true }).click()
  await expect(page).toHaveURL(/\/services\/changement-gerant\/commencer$/)
})

test("la page démarche porte ses métadonnées et ses données structurées", async ({ page }) => {
  await page.goto("/services/creation-entreprise")
  await expect(page).toHaveTitle("Créer une SARL ou SUARL au Bénin en ligne — LegalDoc BJ")
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/services\/creation-entreprise$/)
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents()
  const types = blocks.flatMap((b) => {
    const data = JSON.parse(b)
    return (Array.isArray(data) ? data : [data]).map((d: { "@type": string }) => d["@type"])
  })
  expect(types).toEqual(expect.arrayContaining(["Service", "FAQPage"]))
})

test("sitemap et robots sont servis", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text()
  expect(sitemap).toContain("/services/creation-entreprise</loc>")
  expect(sitemap).not.toContain("/admin")
  const robots = await (await request.get("/robots.txt")).text()
  expect(robots).toContain("Disallow: /admin")
  expect(robots).toContain("Sitemap:")
})

test("« Qui sommes-nous » est accessible depuis le pied de page", async ({ page }) => {
  await page.goto("/services")
  await page.getByRole("contentinfo").getByRole("link", { name: "Qui sommes-nous" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Qui sommes-nous" })).toBeVisible()
})
