import { describe, expect, it } from "vitest"
import {
  getDeliverableBlobPathname,
  getOwnedBlobPathname,
  isAllowedUploadType,
  isDeliverableUploadType,
  parseDeliverablePathname,
  userUploadPrefix,
} from "@/lib/uploads"

const base = "https://abc123.private.blob.vercel-storage.com"

describe("getOwnedBlobPathname", () => {
  it("accepte un blob sous le préfixe de l'utilisateur", () => {
    expect(getOwnedBlobPathname(`${base}/requests/u1/x-abc.pdf`, "u1")).toBe("requests/u1/x-abc.pdf")
  })

  it("refuse le blob d'un autre utilisateur", () => {
    expect(getOwnedBlobPathname(`${base}/requests/u2/x.pdf`, "u1")).toBeNull()
    // u1 ne doit pas pouvoir viser u10
    expect(getOwnedBlobPathname(`${base}/requests/u10/x.pdf`, "u1")).toBeNull()
  })

  it("refuse les hôtes étrangers, le http, les remontées de chemin et les paramètres", () => {
    expect(getOwnedBlobPathname("https://evil.example.com/requests/u1/x.pdf", "u1")).toBeNull()
    expect(getOwnedBlobPathname("http://abc.blob.vercel-storage.com/requests/u1/x.pdf", "u1")).toBeNull()
    expect(getOwnedBlobPathname(`${base}/requests/u1/../u2/x.pdf`, "u1")).toBeNull()
    expect(getOwnedBlobPathname(`${base}/requests/u1/%2e%2e/u2/x.pdf`, "u1")).toBeNull()
    expect(getOwnedBlobPathname(`${base}/requests/u1/x.pdf?download=1`, "u1")).toBeNull()
    expect(getOwnedBlobPathname("pas une url", "u1")).toBeNull()
  })

  it("utilise un préfixe terminé par /", () => {
    expect(userUploadPrefix("u1")).toBe("requests/u1/")
  })
})

describe("isAllowedUploadType", () => {
  it("n'accepte que PDF, JPEG et PNG", () => {
    expect(isAllowedUploadType("application/pdf")).toBe(true)
    expect(isAllowedUploadType("image/png")).toBe(true)
    expect(isAllowedUploadType("image/svg+xml")).toBe(false)
    expect(isAllowedUploadType("text/html")).toBe(false)
    expect(isAllowedUploadType("toString")).toBe(false)
  })
})

describe("documents finaux (livrables)", () => {
  const req = "0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e"
  const other = "11111111-2222-4333-8444-555555555555"

  it("lit l'UUID de la demande dans le chemin", () => {
    expect(parseDeliverablePathname(`deliverables/${req}/x-statuts.pdf`)).toBe(req)
    expect(parseDeliverablePathname(`deliverables/${req.toUpperCase()}/x.pdf`)).toBe(req)
  })

  it("refuse un chemin mal formé", () => {
    expect(parseDeliverablePathname("deliverables/pas-un-uuid/x.pdf")).toBeNull()
    expect(parseDeliverablePathname(`deliverables/${req}/sous/dossier.pdf`)).toBeNull()
    expect(parseDeliverablePathname(`deliverables/${req}/../x.pdf`)).toBeNull()
    expect(parseDeliverablePathname(`requests/${req}/x.pdf`)).toBeNull()
    expect(parseDeliverablePathname(`deliverables/${req}/`)).toBeNull()
  })

  it("n'accepte que les blobs de la demande visée dans notre store", () => {
    expect(getDeliverableBlobPathname(`${base}/deliverables/${req}/x.pdf`, req)).toBe(`deliverables/${req}/x.pdf`)
    expect(getDeliverableBlobPathname(`${base}/deliverables/${other}/x.pdf`, req)).toBeNull()
    expect(getDeliverableBlobPathname(`${base}/requests/u1/x.pdf`, req)).toBeNull()
    expect(getDeliverableBlobPathname(`https://evil.example.com/deliverables/${req}/x.pdf`, req)).toBeNull()
    expect(getDeliverableBlobPathname(`${base}/deliverables/${req}/x.pdf?download=1`, req)).toBeNull()
  })

  it("accepte le Word (.docx) en plus des types des pièces client", () => {
    expect(isDeliverableUploadType("application/pdf")).toBe(true)
    expect(isDeliverableUploadType("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(true)
    expect(isAllowedUploadType("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(false)
    expect(isDeliverableUploadType("application/msword")).toBe(false)
    expect(isDeliverableUploadType("text/html")).toBe(false)
  })
})
