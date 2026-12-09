import { describe, expect, it } from "vitest"
import { normalizeWhatsAppNumber, whatsAppLink } from "@/lib/contact"

describe("numéro WhatsApp", () => {
  it("normalise les formats courants", () => {
    expect(normalizeWhatsAppNumber("+229 01 97 00 00 00")).toBe("2290197000000")
    expect(normalizeWhatsAppNumber("00229 (01) 97-00-00-00")).toBe("2290197000000")
    expect(normalizeWhatsAppNumber("229.97.00.00.00")).toBe("22997000000")
  })

  it("vide ou invalide : pas de numéro (bouton masqué)", () => {
    expect(normalizeWhatsAppNumber(undefined)).toBeNull()
    expect(normalizeWhatsAppNumber("")).toBeNull()
    expect(normalizeWhatsAppNumber("   ")).toBeNull()
    expect(normalizeWhatsAppNumber("à fournir")).toBeNull()
    expect(normalizeWhatsAppNumber("1234")).toBeNull()
    expect(whatsAppLink(null)).toBeNull()
  })

  it("lien wa.me sans donnée personnelle, texte encodé", () => {
    expect(whatsAppLink("22997000000")).toBe(
      `https://wa.me/22997000000?text=${encodeURIComponent("Bonjour, j'ai une question sur LegalDoc BJ.")}`
    )
    const link = new URL(whatsAppLink("22997000000", "Création de SARL & co")!)
    expect(link.hostname).toBe("wa.me")
    expect(link.searchParams.get("text")).toBe("Bonjour, j'ai une question sur la démarche « Création de SARL & co ».")
  })
})
