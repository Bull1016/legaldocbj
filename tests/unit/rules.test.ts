import { describe, expect, it } from "vitest"
import { canStaffTransition, formatPrice, isRequestStatus, REQUEST_STATUSES } from "@/lib/status"
import { hasPermission, isAdmin, isStaff } from "@/lib/roles"
import { canStaffAccessRequest, canStaffAssign, seesAllRequests } from "@/lib/request-access"
import { addDays, getPlan, PLANS } from "@/lib/plans"
import { escapeHtml } from "@/lib/html"

describe("transitions de statut", () => {
  it("suit le cycle métier", () => {
    expect(canStaffTransition("submitted", "in_review")).toBe(true)
    expect(canStaffTransition("in_review", "need_info")).toBe(true)
    expect(canStaffTransition("in_review", "completed")).toBe(true)
    expect(canStaffTransition("need_info", "in_review")).toBe(true)
  })

  it("interdit les retours en arrière et les états finaux", () => {
    expect(canStaffTransition("submitted", "draft")).toBe(false)
    expect(canStaffTransition("completed", "in_review")).toBe(false)
    expect(canStaffTransition("rejected", "submitted")).toBe(false)
    expect(canStaffTransition("draft", "submitted")).toBe(false)
  })

  it("refuse les statuts inconnus", () => {
    expect(canStaffTransition("submitted", "hacked")).toBe(false)
    expect(isRequestStatus("hacked")).toBe(false)
    expect(REQUEST_STATUSES.every(isRequestStatus)).toBe(true)
  })
})

describe("rôles", () => {
  it("distingue client, agent et admin", () => {
    expect(isStaff("client")).toBe(false)
    expect(isStaff("agent")).toBe(true)
    expect(isAdmin("agent")).toBe(false)
    expect(hasPermission("agent", "roles.manage")).toBe(false)
    expect(hasPermission("admin", "roles.manage")).toBe(true)
    expect(hasPermission("superadmin", "roles.manage")).toBe(false)
    expect(hasPermission(null, "requests.view.own")).toBe(false)
  })
})

describe("offres et montants", () => {
  it("expose des prix entiers en XOF, sauf l'offre sur devis", () => {
    expect(getPlan("starter")?.price).toBe(15000)
    expect(getPlan("enterprise")?.price).toBeNull()
    expect(PLANS.every((p) => p.price === null || Number.isInteger(p.price))).toBe(true)
  })

  it("ajoute des jours sans muter la date d'origine", () => {
    const start = new Date("2026-01-31T12:00:00Z")
    expect(addDays(start, 30).toISOString()).toBe("2026-03-02T12:00:00.000Z")
    expect(start.toISOString()).toBe("2026-01-31T12:00:00.000Z")
  })

  it("affiche « Gratuit » pour un prix nul", () => {
    expect(formatPrice(0)).toBe("Gratuit")
    expect(formatPrice(5000)).toMatch(/5\s?000/)
  })
})

describe("escapeHtml", () => {
  it("neutralise les caractères HTML", () => {
    expect(escapeHtml(`<img src=x onerror="a">'&`)).toBe("&lt;img src=x onerror=&quot;a&quot;&gt;&#39;&amp;")
  })
})

describe("accès des agents aux demandes (D9)", () => {
  const admin = { id: "a", role: "admin" }
  const agent = { id: "g", role: "agent" }
  const client = { id: "c", role: "client" }

  it("admin : tout ; agent : ses demandes et la file non assignée", () => {
    expect(seesAllRequests(admin)).toBe(true)
    expect(seesAllRequests(agent)).toBe(false)
    expect(canStaffAccessRequest(admin, { assignedTo: "autre" })).toBe(true)
    expect(canStaffAccessRequest(agent, { assignedTo: null })).toBe(true)
    expect(canStaffAccessRequest(agent, { assignedTo: "g" })).toBe(true)
    expect(canStaffAccessRequest(agent, { assignedTo: "autre" })).toBe(false)
    expect(canStaffAccessRequest(client, { assignedTo: null })).toBe(false)
  })

  it("un agent n'assigne qu'à lui-même ou à la file", () => {
    expect(canStaffAssign(agent, "g")).toBe(true)
    expect(canStaffAssign(agent, null)).toBe(true)
    expect(canStaffAssign(agent, "autre")).toBe(false)
    expect(canStaffAssign(admin, "autre")).toBe(true)
    expect(hasPermission("agent", "requests.view.all")).toBe(false)
    expect(hasPermission("agent", "requests.view.assigned")).toBe(true)
  })
})
