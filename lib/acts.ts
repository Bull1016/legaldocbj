import "server-only"

import { and, asc, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  documentType,
  documentTypeTemplate,
  legalTemplate,
  request,
  requestValue,
  user,
  type ActFormat,
  type RequestActMissing,
} from "@/lib/db/schema"
import { buildActScope, parseActTemplate, renderActNodes } from "@/lib/act-template"
import { loadFormDefinition } from "@/lib/questionnaire"
import { answersFromStoredValues } from "@/lib/request-answers"
import { buildTemplateFile, templateFileName, TEMPLATE_FORMATS } from "@/lib/template-documents"

// Génération des actes d'une demande (lot E1) : les modèles rattachés à la démarche sont
// remplis avec les réponses du questionnaire. Le résultat est un brouillon (request_act)
// que le personnel relit avant de le publier comme document final.

type Executor = Pick<typeof db, "select">

export type ActLink = {
  id: number
  publicId: string
  templateId: number
  templatePublicId: string
  templateTitle: string
  content: string
  label: string
  format: ActFormat
  mapping: Record<string, string>
  active: boolean
  sortOrder: number
}

/** Modèles d'actes d'une démarche, dans l'ordre (actifs seulement si `activeOnly`). */
export async function loadActLinks(
  documentTypeId: number,
  { activeOnly = false, executor = db }: { activeOnly?: boolean; executor?: Executor } = {}
): Promise<ActLink[]> {
  const rows = await executor
    .select({
      id: documentTypeTemplate.id,
      publicId: documentTypeTemplate.publicId,
      templateId: legalTemplate.id,
      templatePublicId: legalTemplate.publicId,
      templateTitle: legalTemplate.title,
      content: legalTemplate.content,
      label: documentTypeTemplate.label,
      format: documentTypeTemplate.format,
      mapping: documentTypeTemplate.mapping,
      active: documentTypeTemplate.active,
      sortOrder: documentTypeTemplate.sortOrder,
    })
    .from(documentTypeTemplate)
    .innerJoin(legalTemplate, eq(legalTemplate.id, documentTypeTemplate.templateId))
    .where(
      activeOnly
        ? and(eq(documentTypeTemplate.documentTypeId, documentTypeId), eq(documentTypeTemplate.active, true))
        : eq(documentTypeTemplate.documentTypeId, documentTypeId)
    )
    .orderBy(asc(documentTypeTemplate.sortOrder), asc(documentTypeTemplate.id))
  return rows.map((row) => ({ ...row, format: row.format === "pdf" ? "pdf" : "docx" }))
}

export type RenderedAct = { content: string; missing: RequestActMissing[] }

/**
 * Prépare le rendu des actes d'une demande : réponses enregistrées (champs archivés
 * compris, pour les anciennes demandes) et informations de la demande.
 */
export async function prepareActRendering(req: typeof request.$inferSelect, executor: Executor = db) {
  const queries = [
    () => loadFormDefinition(req.documentTypeId, { activeOnly: false, executor }),
    () =>
      executor
        .select({
          fieldId: requestValue.fieldId,
          itemIndex: requestValue.itemIndex,
          value: requestValue.value,
          fileUrl: requestValue.fileUrl,
          fileName: requestValue.fileName,
        })
        .from(requestValue)
        .where(eq(requestValue.requestId, req.id)),
    () =>
      executor
        .select({ client: user.name, demarche: documentType.name })
        .from(request)
        .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
        .leftJoin(user, eq(user.id, request.userId))
        .where(eq(request.id, req.id))
        .limit(1),
  ] as const
  // Une transaction n'exécute qu'une requête à la fois : en parallèle seulement sur le pool.
  const [definition, rows, [meta]] =
    executor === db
      ? await Promise.all([queries[0](), queries[1](), queries[2]()])
      : [await queries[0](), await queries[1](), await queries[2]()]
  const { answers } = answersFromStoredValues(definition, rows)

  return (link: Pick<ActLink, "content" | "mapping">, date = new Date()): RenderedAct => {
    const parsed = parseActTemplate(link.content)
    if (!parsed.ok) throw new Error(parsed.error)
    const { scope, labels } = buildActScope(definition, answers, link.mapping)
    const result = renderActNodes(parsed.nodes, scope, {
      labels,
      date,
      meta: {
        "@reference": req.reference,
        "@client": meta?.client ?? "",
        "@demarche": meta?.demarche ?? "",
        "@formule": req.pricing?.offer.name ?? "",
      },
    })
    return { content: result.text, missing: result.missing }
  }
}

/** Fichier d'un acte (Word ou PDF), construit côté serveur avec les mêmes fonctions que la bibliothèque. */
export async function buildActFile(label: string, content: string, format: ActFormat) {
  const blob = await buildTemplateFile(label, content, format)
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    contentType: TEMPLATE_FORMATS[format].mime,
    fileName: templateFileName(label, format),
  }
}
