import { expect, test } from "@playwright/test"

test("les en-têtes de sécurité sont envoyés", async ({ request }) => {
  const res = await request.get("/")
  expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'")
  expect(res.headers()["x-frame-options"]).toBe("DENY")
  expect(res.headers()["x-content-type-options"]).toBe("nosniff")
})

test("les pages protégées redirigent vers la connexion", async ({ request }) => {
  for (const path of ["/dashboard", "/admin", "/dashboard/entreprise", "/compte/securite"]) {
    const res = await request.get(path, { maxRedirects: 0 })
    expect(res.status(), path).toBeGreaterThanOrEqual(300)
    expect(res.status(), path).toBeLessThan(400)
    expect(res.headers().location, path).toMatch(/\/sign-in\?next=/)
  }
  // Ancienne adresse conservée par redirection.
  const legacy = await request.get("/mon-entreprise", { maxRedirects: 0 })
  expect(legacy.headers().location).toMatch(/\/dashboard\/entreprise$/)
})

test("l'ancien assistant redirige vers la FAQ guidée", async ({ page }) => {
  await page.goto("/assistant")
  await expect(page).toHaveURL(/\/faq$/)
  await page.getByLabel("Rechercher dans la FAQ").fill("casier")
  await expect(page.getByText("Comment obtenir un casier judiciaire")).toBeVisible()
})

test("le modèle réservé n'est pas envoyé à un visiteur", async ({ request }) => {
  const html = await (await request.get("/modeles-juridiques")).text()
  expect(html).toContain("Procès-verbal d")
  expect(html).not.toContain("PREMIÈRE RÉSOLUTION")
})
