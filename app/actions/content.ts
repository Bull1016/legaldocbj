"use server"

import { and, eq, isNull, ne } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { legalTemplate, resourceArticle } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { resolveCategory } from "@/lib/category-store"
import { requireAdmin } from "@/lib/authz"
import { publicIdSchema } from "@/lib/public-id"

// Back-office des contenus : modèles d'actes et articles (admin uniquement).

const templateSchema = z
  .object({
    id: publicIdSchema.optional(),
    title: z.string().trim().min(1, "Le titre est obligatoire").max(200),
    categoryId: z.number({ error: "La catégorie est obligatoire" }).int().positive("La catégorie est obligatoire"),
    description: z.string().trim().max(1000).optional(),
    fields: z
      .array(
        z.object({
          key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/, "Clé de champ invalide (lettres, chiffres, _)"),
          label: z.string().trim().min(1).max(200),
          placeholder: z.string().trim().max(200).optional(),
        })
      )
      .max(30, "30 champs maximum"),
    content: z.string().trim().min(1, "Le texte du modèle est obligatoire").max(50000),
    isFree: z.boolean(),
    price: z.number().int().min(0).max(10_000_000),
    published: z.boolean(),
  })
  .superRefine((t, ctx) => {
    if (!t.isFree && t.price < 1) {
      ctx.addIssue({ code: "custom", message: "Le prix est obligatoire pour un modèle payant" })
    }
    const keys = new Set<string>()
    for (const f of t.fields) {
      if (keys.has(f.key)) ctx.addIssue({ code: "custom", message: `La clé « ${f.key} » est utilisée deux fois` })
      if (f.key === "date") ctx.addIssue({ code: "custom", message: "« date » est réservé (date du jour)" })
      keys.add(f.key)
    }
  })

export type TemplateInput = z.input<typeof templateSchema>

export async function saveLegalTemplateAction(raw: TemplateInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = templateSchema.parse(raw)
    const baseValues = {
      title: input.title,
      description: input.description || null,
      fields: input.fields.map((f) => ({ key: f.key, label: f.label, ...(f.placeholder ? { placeholder: f.placeholder } : {}) })),
      content: input.content,
      isFree: input.isFree,
      price: input.isFree ? 0 : input.price,
      published: input.published,
    }

    const id = await db.transaction(async (tx) => {
      const category = await resolveCategory("legal_template", input.categoryId, tx)
      const values = { ...baseValues, category: category.name, categoryId: category.id }
      let saved: { id: number; publicId: string }
      if (input.id) {
        const [updated] = await tx
          .update(legalTemplate)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(legalTemplate.publicId, input.id))
          .returning({ id: legalTemplate.id, publicId: legalTemplate.publicId })
        if (!updated) throw new ActionError("Modèle introuvable")
        saved = updated
      } else {
        const [created] = await tx
          .insert(legalTemplate)
          .values(values)
          .returning({ id: legalTemplate.id, publicId: legalTemplate.publicId })
        saved = created
      }
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "LEGAL_TEMPLATE_SAVED",
          entityType: "legal_template",
          entityId: saved.id,
          details: { created: !input.id, published: input.published, isFree: input.isFree },
        },
        tx
      )
      return saved.publicId
    })

    revalidatePath("/modeles-juridiques")
    revalidatePath("/admin/modeles")
    return { id }
  })
}

const templateIdSchema = publicIdSchema
const TEMPLATE_PRICE_MAX = 10_000_000

async function updateTemplateFlags(
  publicId: string,
  changes: { published?: boolean; isFree?: boolean; price?: number },
  me: Awaited<ReturnType<typeof requireAdmin>>
) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: legalTemplate.id, published: legalTemplate.published, isFree: legalTemplate.isFree, price: legalTemplate.price })
      .from(legalTemplate)
      .where(eq(legalTemplate.publicId, publicId))
      .limit(1)
    if (!row) throw new ActionError("Modèle introuvable")
    const { id, ...current } = row

    await tx.update(legalTemplate).set({ ...changes, updatedAt: new Date() }).where(eq(legalTemplate.id, id))
    await createAuditLog(
      {
        actorId: me.id,
        actorName: me.name,
        actorRole: me.role,
        action: "LEGAL_TEMPLATE_SAVED",
        entityType: "legal_template",
        entityId: id,
        details: { before: current, after: { ...current, ...changes } },
      },
      tx
    )
  })
  revalidatePath("/modeles-juridiques")
  revalidatePath("/admin/modeles")
}

/** Publie ou dépublie un modèle (interrupteur « État » de la liste). */
export async function setTemplatePublishedAction(id: string, published: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = z.object({ id: templateIdSchema, published: z.boolean({ error: "État invalide" }) }).parse({ id, published })
    await updateTemplateFlags(input.id, { published: input.published }, me)
    return undefined
  })
}

const templateAccessSchema = z.discriminatedUnion("isFree", [
  z.object({ id: templateIdSchema, isFree: z.literal(true) }),
  z.object({
    id: templateIdSchema,
    isFree: z.literal(false),
    price: z
      .number({ error: "Le prix est obligatoire pour un modèle payant" })
      .int("Le prix doit être un nombre entier (XOF)")
      .min(1, "Le prix est obligatoire pour un modèle payant")
      .max(TEMPLATE_PRICE_MAX, "Prix trop élevé"),
  }),
])

/** Passe un modèle en gratuit, ou en payant (réservé aux abonnés) avec un prix obligatoire. */
export async function setTemplateAccessAction(raw: z.input<typeof templateAccessSchema>): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = templateAccessSchema.parse(raw)
    await updateTemplateFlags(
      input.id,
      input.isFree ? { isFree: true, price: 0 } : { isFree: false, price: input.price },
      me
    )
    return undefined
  })
}

const articleSchema = z.object({
  id: publicIdSchema.optional(),
  title: z.string().trim().min(1, "Le titre est obligatoire").max(200),
  slug: z
    .string()
    .trim()
    .max(150)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug invalide (lettres minuscules, chiffres et tirets)"),
  categoryId: z.number({ error: "La catégorie est obligatoire" }).int().positive("La catégorie est obligatoire"),
  summary: z.string().trim().max(500).optional(),
  content: z.string().trim().min(1, "Le contenu est obligatoire").max(100000),
  published: z.boolean(),
})

export type ArticleInput = z.input<typeof articleSchema>

export async function saveResourceArticleAction(raw: ArticleInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = articleSchema.parse(raw)

    const result = await db.transaction(async (tx) => {
      const [conflict] = await tx
        .select({ id: resourceArticle.id, archivedAt: resourceArticle.archivedAt })
        .from(resourceArticle)
        .where(
          input.id
            ? and(eq(resourceArticle.slug, input.slug), ne(resourceArticle.publicId, input.id))
            : eq(resourceArticle.slug, input.slug)
        )
        .limit(1)
      if (conflict) {
        throw new ActionError(
          conflict.archivedAt
            ? `Le slug « ${input.slug} » est déjà utilisé par un article archivé`
            : `Le slug « ${input.slug} » est déjà utilisé`
        )
      }

      const category = await resolveCategory("resource_article", input.categoryId, tx)
      const values = {
        title: input.title,
        slug: input.slug,
        category: category.name,
        categoryId: category.id,
        summary: input.summary || null,
        content: input.content,
        published: input.published,
      }
      let saved: { id: number; publicId: string; previousSlug?: string }
      if (input.id) {
        const [previous] = await tx
          .select({ id: resourceArticle.id, slug: resourceArticle.slug })
          .from(resourceArticle)
          .where(and(eq(resourceArticle.publicId, input.id), isNull(resourceArticle.archivedAt)))
          .limit(1)
        if (!previous) throw new ActionError("Article introuvable")
        await tx.update(resourceArticle).set({ ...values, updatedAt: new Date() }).where(eq(resourceArticle.id, previous.id))
        saved = { id: previous.id, publicId: input.id, previousSlug: previous.slug }
      } else {
        const [created] = await tx
          .insert(resourceArticle)
          .values(values)
          .returning({ id: resourceArticle.id, publicId: resourceArticle.publicId })
        saved = created
      }
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "RESOURCE_ARTICLE_SAVED",
          entityType: "resource_article",
          entityId: saved.id,
          details: { slug: input.slug, published: input.published, created: !input.id },
        },
        tx
      )
      return saved
    })

    revalidatePath("/ressources")
    revalidatePath(`/ressources/${input.slug}`)
    if (result.previousSlug) revalidatePath(`/ressources/${result.previousSlug}`)
    revalidatePath("/admin/articles")
    return { id: result.publicId }
  })
}

const articleIdSchema = publicIdSchema

/** Article non archivé, verrouillé jusqu'à la fin de la transaction. */
async function lockActiveArticle(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], publicId: string) {
  const [row] = await tx
    .select({ id: resourceArticle.id, slug: resourceArticle.slug, published: resourceArticle.published })
    .from(resourceArticle)
    .where(and(eq(resourceArticle.publicId, publicId), isNull(resourceArticle.archivedAt)))
    .limit(1)
    .for("update")
  if (!row) throw new ActionError("Article introuvable")
  return row
}

function revalidateArticle(slug: string) {
  revalidatePath("/ressources")
  revalidatePath(`/ressources/${slug}`)
  revalidatePath("/admin/articles")
}

/** Publie ou dépublie un article (interrupteur « État » de la liste). */
export async function setArticlePublishedAction(id: string, published: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = z.object({ id: articleIdSchema, published: z.boolean({ error: "État invalide" }) }).parse({ id, published })
    const slug = await db.transaction(async (tx) => {
      const current = await lockActiveArticle(tx, input.id)
      await tx
        .update(resourceArticle)
        .set({ published: input.published, updatedAt: new Date() })
        .where(eq(resourceArticle.id, current.id))
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "RESOURCE_ARTICLE_SAVED",
          entityType: "resource_article",
          entityId: current.id,
          details: { slug: current.slug, before: { published: current.published }, after: { published: input.published } },
        },
        tx
      )
      return current.slug
    })
    revalidateArticle(slug)
    return undefined
  })
}

/** « Supprime » un article : archivage (retiré des listes et de /ressources, conservé en base). */
export async function archiveResourceArticleAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const publicId = articleIdSchema.parse(id)
    const slug = await db.transaction(async (tx) => {
      const current = await lockActiveArticle(tx, publicId)
      const articleId = current.id
      const now = new Date()
      await tx.update(resourceArticle).set({ archivedAt: now, updatedAt: now }).where(eq(resourceArticle.id, articleId))
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "RESOURCE_ARTICLE_ARCHIVED",
          entityType: "resource_article",
          entityId: articleId,
          details: { slug: current.slug, published: current.published },
        },
        tx
      )
      return current.slug
    })
    revalidateArticle(slug)
    return undefined
  })
}
