import "server-only"

import { get } from "@vercel/blob"

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

/** Types de pièces acceptés, avec leur signature binaire (magic bytes). */
export const ALLOWED_UPLOAD_TYPES = {
  "application/pdf": { extension: ".pdf", magic: [[0x25, 0x50, 0x44, 0x46, 0x2d]] }, // %PDF-
  "image/jpeg": { extension: ".jpg", magic: [[0xff, 0xd8, 0xff]] },
  "image/png": { extension: ".png", magic: [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]] },
} as const satisfies Record<string, { extension: string; magic: number[][] }>

export type AllowedUploadType = keyof typeof ALLOWED_UPLOAD_TYPES

export function isAllowedUploadType(contentType: string): contentType is AllowedUploadType {
  return Object.hasOwn(ALLOWED_UPLOAD_TYPES, contentType)
}

export const DOCX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

/** Documents finaux déposés par le personnel : pièces client + Word (.docx, archive ZIP). */
export const DELIVERABLE_UPLOAD_TYPES = {
  ...ALLOWED_UPLOAD_TYPES,
  [DOCX_CONTENT_TYPE]: { extension: ".docx", magic: [[0x50, 0x4b, 0x03, 0x04]] }, // PK\x03\x04
} as const satisfies Record<string, { extension: string; magic: number[][] }>

export type DeliverableUploadType = keyof typeof DELIVERABLE_UPLOAD_TYPES

export function isDeliverableUploadType(contentType: string): contentType is DeliverableUploadType {
  return Object.hasOwn(DELIVERABLE_UPLOAD_TYPES, contentType)
}

type UploadTypeTable = Record<string, { extension: string; magic: readonly (readonly number[])[] }>

/** Préfixe obligatoire des blobs d'un utilisateur. */
export function userUploadPrefix(userId: string) {
  return `requests/${userId}/`
}

/**
 * Vérifie qu'une URL de blob envoyée par le client désigne bien un fichier privé
 * de cet utilisateur dans notre store, et renvoie son chemin.
 */
export function getOwnedBlobPathname(fileUrl: string, userId: string): string | null {
  let url: URL
  try {
    url = new URL(fileUrl)
  } catch {
    return null
  }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".blob.vercel-storage.com")) return null
  if (url.search || url.hash) return null
  const pathname = decodeURIComponent(url.pathname.replace(/^\/+/, ""))
  if (pathname.includes("..") || !pathname.startsWith(userUploadPrefix(userId))) return null
  return pathname
}

/** Préfixe des documents finaux d'une demande (identifiée par son UUID public). */
export function deliverableUploadPrefix(requestPublicId: string) {
  return `deliverables/${requestPublicId}/`
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** UUID de la demande visé par un chemin `deliverables/{uuid}/…`, ou null. */
export function parseDeliverablePathname(pathname: string): string | null {
  if (pathname.includes("..")) return null
  const match = /^deliverables\/([^/]+)\/[^/]+$/.exec(pathname)
  return match && UUID_RE.test(match[1]) ? match[1].toLowerCase() : null
}

/**
 * Vérifie qu'une URL de blob envoyée par le personnel désigne bien un document
 * final de cette demande dans notre store, et renvoie son chemin.
 */
export function getDeliverableBlobPathname(fileUrl: string, requestPublicId: string): string | null {
  let url: URL
  try {
    url = new URL(fileUrl)
  } catch {
    return null
  }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".blob.vercel-storage.com")) return null
  if (url.search || url.hash) return null
  const pathname = decodeURIComponent(url.pathname.replace(/^\/+/, ""))
  if (parseDeliverablePathname(pathname) !== requestPublicId.toLowerCase()) return null
  return pathname
}

function startsWith(bytes: Uint8Array, signature: readonly number[]) {
  return signature.length <= bytes.length && signature.every((byte, i) => bytes[i] === byte)
}

/** Lit les premiers octets du blob et vérifie qu'ils correspondent à un type autorisé. */
export async function verifyUploadedBlob<T extends UploadTypeTable = typeof ALLOWED_UPLOAD_TYPES>(
  fileUrl: string,
  allowedTypes: T = ALLOWED_UPLOAD_TYPES as unknown as T,
): Promise<{ ok: true; contentType: keyof T & string; size: number } | { ok: false; error: string }> {
  const result = await get(fileUrl, { access: "private", useCache: false })
  if (!result || result.statusCode !== 200 || !result.stream) {
    return { ok: false, error: "Pièce jointe introuvable" }
  }

  const { contentType, size } = result.blob
  if (!Object.hasOwn(allowedTypes, contentType)) {
    await result.stream.cancel()
    return { ok: false, error: "Type de fichier non autorisé" }
  }
  if (size > MAX_UPLOAD_BYTES) {
    await result.stream.cancel()
    return { ok: false, error: "Le fichier dépasse 10 Mo" }
  }

  const reader = result.stream.getReader()
  const header = new Uint8Array(16)
  let read = 0
  try {
    while (read < header.length) {
      const { done, value } = await reader.read()
      if (done || !value) break
      const chunk = value.subarray(0, header.length - read)
      header.set(chunk, read)
      read += chunk.length
    }
  } finally {
    await reader.cancel().catch(() => {})
  }

  const bytes = header.subarray(0, read)
  const matches = allowedTypes[contentType].magic.some((sig) => startsWith(bytes, sig))
  if (!matches) return { ok: false, error: "Le contenu du fichier ne correspond pas à son type" }

  return { ok: true, contentType, size }
}
