import { describe, expect, it } from "vitest"
import { getOwnedBlobPathname, isAllowedUploadType, userUploadPrefix } from "@/lib/uploads"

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
