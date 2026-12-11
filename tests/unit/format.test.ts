import { describe, expect, it } from "vitest"
import { formatDate, formatDateTime, formatLongDate, formatTime } from "@/lib/format"

describe("format (heure de Porto-Novo, UTC+1)", () => {
  // 23 h 30 UTC le 31 décembre = 0 h 30 le 1er janvier au Bénin.
  const lateUtc = new Date("2026-12-31T23:30:00Z")

  it("affiche la date du Bénin, pas celle du serveur en UTC", () => {
    expect(formatDate(lateUtc)).toBe("01/01/2027")
    expect(formatTime(lateUtc)).toBe("00:30")
    expect(formatDateTime(lateUtc)).toBe("01/01/2027 00:30")
    expect(formatLongDate(lateUtc)).toBe("1 janvier 2027")
  })

  it("accepte une chaîne ISO ou un horodatage", () => {
    expect(formatDate("2026-06-15T10:00:00Z")).toBe("15/06/2026")
    expect(formatDate(Date.UTC(2026, 5, 15, 10))).toBe("15/06/2026")
  })

  it("renvoie une chaîne vide pour une date absente ou invalide", () => {
    expect(formatDate(null)).toBe("")
    expect(formatDate(undefined)).toBe("")
    expect(formatDateTime("pas une date")).toBe("")
  })
})
