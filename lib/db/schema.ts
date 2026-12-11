import {
  pgTable,
  text,
  timestamp,
  boolean,
  serial,
  integer,
  index,
  uniqueIndex,
  check,
  jsonb,
  bigint,
  uuid,
  primaryKey,
  unique,
  type AnyPgColumn,
} from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import type { VisibleIf } from "@/lib/form-logic"
import type { PricingSnapshot } from "@/lib/pricing"
import type { ServiceFaqItem, ServiceStepContent } from "@/lib/service-content"

// ---------------------------------------------------------------------------
// Better Auth tables (column names must stay camelCase to match Better Auth)
// ---------------------------------------------------------------------------

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("emailVerified").notNull().default(false),
    image: text("image"),
    role: text("role").notNull().default("client"),
    twoFactorEnabled: boolean("twoFactorEnabled").notNull().default(false),
    twoFactorSecret: text("twoFactorSecret"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [check("user_role_check", sql`${table.role} in ('admin', 'agent', 'client')`)]
)

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expiresAt").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
})

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt"),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

// Better Auth rate limiting (rateLimit.storage = "database", efficace en serverless).
export const rateLimit = pgTable("rateLimit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("lastRequest", { mode: "number" }).notNull(),
})

export const twoFactor = pgTable(
  "twoFactor",
  {
    id: text("id").primaryKey(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    secret: text("secret").notNull(),
    backupCodes: text("backupCodes").notNull(),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failedVerificationCount").notNull().default(0),
    lockedUntil: timestamp("lockedUntil"),
  },
  (table) => [
    index("two_factor_user_id_idx").on(table.userId),
    index("two_factor_secret_idx").on(table.secret),
  ]
)

// ---------------------------------------------------------------------------
// Application tables
// ---------------------------------------------------------------------------

// Catégories gérées en base (démarches, modèles d'actes, articles), une liste par domaine.
// Domaines autorisés : voir CATEGORY_DOMAINS dans lib/categories.ts (à garder synchronisé avec le CHECK).
// Le nom est aussi recopié dans la colonne texte `category` des contenus (lecture publique).
export const contentCategory = pgTable(
  "category",
  {
    id: serial("id").primaryKey(),
    domain: text("domain").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("category_domain_name_unique").on(table.domain, sql`lower(${table.name})`),
    check(
      "category_domain_check",
      sql`${table.domain} in ('document_type', 'legal_template', 'resource_article')`
    ),
  ]
)

// A document type = a "démarche" the platform offers (e.g. Casier judiciaire, Création SARL...).
export const documentType = pgTable(
  "document_type",
  {
  id: serial("id").primaryKey(),
  // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
  publicId: uuid("publicId").notNull().defaultRandom().unique(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  category: text("category"),
  categoryId: integer("categoryId").references(() => contentCategory.id, { onDelete: "restrict" }),
  // Prix d'appel (« à partir de ») : formule active la moins chère, frais légaux compris.
  // Recalculé à chaque enregistrement des formules (lot D) ; le montant payé vient de la
  // formule choisie sur la demande, jamais de cette colonne.
  price: integer("price").notNull().default(0), // in XOF
  active: boolean("active").notNull().default(true),
  country: text("country").notNull().default("BJ"),
  // Contenu de la page publique (lot F2, voir lib/service-content.ts) : promesse, délai
  // indicatif, « Ce qui est inclus », déroulé, FAQ et balises de référencement.
  tagline: text("tagline"),
  delayLabel: text("delayLabel"),
  includes: jsonb("includes").$type<string[]>().notNull().default([]),
  steps: jsonb("steps").$type<ServiceStepContent[]>().notNull().default([]),
  faq: jsonb("faq").$type<ServiceFaqItem[]>().notNull().default([]),
  seoTitle: text("seoTitle"),
  seoDescription: text("seoDescription"),
  // Ordre dans sa catégorie du catalogue (croissant, puis par nom).
  sortOrder: integer("sortOrder").notNull().default(0),
  createdBy: text("createdBy").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [check("document_type_price_check", sql`${table.price} >= 0`)]
)

// Formules d'une démarche (Essentiel / Standard / Express…, lot D) : honoraires, contenu,
// délai. Une formule retirée encore choisie par une demande est archivée, pas supprimée.
export const documentOffer = pgTable(
  "document_offer",
  {
    id: serial("id").primaryKey(),
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    documentTypeId: integer("documentTypeId")
      .notNull()
      .references(() => documentType.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    price: integer("price").notNull().default(0), // honoraires, XOF
    features: jsonb("features").$type<string[]>().notNull().default([]),
    delayLabel: text("delayLabel"),
    highlight: boolean("highlight").notNull().default(false),
    // Lot G : honoraires offerts aux abonnés de cette offre et des offres supérieures
    // (frais légaux toujours dus) ; null = jamais incluse.
    includedFromPlan: text("includedFromPlan"),
    sortOrder: integer("sortOrder").notNull().default(0),
    active: boolean("active").notNull().default(true),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    index("document_offer_document_type_id_idx").on(table.documentTypeId),
    uniqueIndex("document_offer_active_key_idx")
      .on(table.documentTypeId, table.key)
      .where(sql`${table.archived} = false`),
    check("document_offer_price_check", sql`${table.price} >= 0`),
    check(
      "document_offer_included_from_plan_check",
      sql`${table.includedFromPlan} is null or ${table.includedFromPlan} in ('starter', 'pro', 'enterprise')`
    ),
  ]
)

// Frais légaux d'une formule (débours encaissés puis reversés, décisions D3/D4) : forfait fixe.
// Recréés à chaque enregistrement : les demandes en gardent une copie figée.
export const documentFee = pgTable(
  "document_fee",
  {
    id: serial("id").primaryKey(),
    offerId: integer("offerId")
      .notNull()
      .references(() => documentOffer.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    amount: integer("amount").notNull(),
    payee: text("payee"), // APIEx, greffe, notaire…
    sortOrder: integer("sortOrder").notNull().default(0),
  },
  (table) => [
    index("document_fee_offer_id_idx").on(table.offerId),
    check("document_fee_amount_check", sql`${table.amount} >= 0`),
  ]
)

// Options payantes d'une démarche (traitement express, domiciliation, annonce légale…).
// `offerKeys` vide = compatible avec toutes les formules.
export const documentOption = pgTable(
  "document_option",
  {
    id: serial("id").primaryKey(),
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    documentTypeId: integer("documentTypeId")
      .notNull()
      .references(() => documentType.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    price: integer("price").notNull().default(0),
    offerKeys: jsonb("offerKeys").$type<string[]>().notNull().default([]),
    sortOrder: integer("sortOrder").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("document_option_key_idx").on(table.documentTypeId, table.key),
    check("document_option_price_check", sql`${table.price} >= 0`),
  ]
)

// Étapes du questionnaire d'une démarche (un écran par étape côté client).
// Un champ sans étape tombe dans une étape virtuelle « Informations » (compatibilité).
// Une étape retirée mais encore référencée par un champ (archivé) est archivée, pas supprimée.
export const documentStep = pgTable(
  "document_step",
  {
    id: serial("id").primaryKey(),
    documentTypeId: integer("documentTypeId")
      .notNull()
      .references(() => documentType.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    sortOrder: integer("sortOrder").notNull().default(0),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [index("document_step_document_type_id_idx").on(table.documentTypeId)]
)

// Bloc répétable (ex. « Associés ») : ses champs sont saisis une fois par élément,
// les réponses portent request_value.itemIndex (0, 1, …).
export const documentFieldGroup = pgTable(
  "document_field_group",
  {
    id: serial("id").primaryKey(),
    documentTypeId: integer("documentTypeId")
      .notNull()
      .references(() => documentType.id, { onDelete: "cascade" }),
    stepId: integer("stepId").references(() => documentStep.id, { onDelete: "set null" }),
    key: text("key").notNull(),
    label: text("label").notNull(),
    itemLabel: text("itemLabel").notNull(),
    minItems: integer("minItems").notNull().default(1),
    maxItems: integer("maxItems").notNull().default(10),
    // Condition d'affichage du bloc entier (voir lib/form-logic.ts).
    visibleIf: jsonb("visibleIf").$type<VisibleIf>(),
    sortOrder: integer("sortOrder").notNull().default(0),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    index("document_field_group_document_type_id_idx").on(table.documentTypeId),
    uniqueIndex("document_field_group_active_key_idx")
      .on(table.documentTypeId, table.key)
      .where(sql`${table.archived} = false`),
    check(
      "document_field_group_items_check",
      sql`${table.minItems} >= 0 and ${table.maxItems} >= 1 and ${table.maxItems} <= 50 and ${table.minItems} <= ${table.maxItems}`
    ),
  ]
)

// Fields the admin/agent defines for a given document type.
// Un champ déjà utilisé par des demandes n'est jamais supprimé : il est archivé
// pour que l'historique garde son libellé.
export const documentField = pgTable(
  "document_field",
  {
    id: serial("id").primaryKey(),
    documentTypeId: integer("documentTypeId")
      .notNull()
      .references(() => documentType.id, { onDelete: "cascade" }),
    stepId: integer("stepId").references((): AnyPgColumn => documentStep.id, { onDelete: "set null" }),
    groupId: integer("groupId").references((): AnyPgColumn => documentFieldGroup.id, { onDelete: "set null" }),
    label: text("label").notNull(),
    fieldKey: text("fieldKey").notNull(),
    fieldType: text("fieldType").notNull().default("text"),
    required: boolean("required").notNull().default(true),
    options: jsonb("options").$type<string[]>(), // options d'une liste (select, radio, multiselect)
    helpText: text("helpText"),
    placeholder: text("placeholder"),
    // Condition d'affichage (voir lib/form-logic.ts) ; un champ masqué n'est jamais enregistré.
    visibleIf: jsonb("visibleIf").$type<VisibleIf>(),
    // questionnaire : saisi avant le paiement ; documents : pièces demandées après (décision D1, lot C).
    phase: text("phase").notNull().default("questionnaire"),
    sortOrder: integer("sortOrder").notNull().default(0),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    index("document_field_document_type_id_idx").on(table.documentTypeId),
    uniqueIndex("document_field_active_key_idx")
      .on(table.documentTypeId, table.fieldKey)
      .where(sql`${table.archived} = false`),
    check(
      "document_field_type_check",
      sql`${table.fieldType} in ('text', 'textarea', 'date', 'number', 'select', 'file', 'email', 'phone', 'checkbox', 'radio', 'multiselect', 'amount')`
    ),
    check("document_field_phase_check", sql`${table.phase} in ('questionnaire', 'documents')`),
  ]
)

// A request created by a client for a given document type.
export const request = pgTable(
  "request",
  {
    id: serial("id").primaryKey(),
    // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    reference: text("reference").notNull().unique(),
    userId: text("userId")
      .notNull()
      .references(() => user.id),
    documentTypeId: integer("documentTypeId")
      .notNull()
      .references(() => documentType.id),
    companyId: integer("companyId").references(() => company.id, { onDelete: "set null" }),
    status: text("status").notNull().default("draft"),
    // Dernière étape du questionnaire enregistrée (reprise du brouillon) ; sans clé étrangère :
    // une étape supprimée ramène simplement à la première.
    lastStepId: integer("lastStepId"),
    paymentStatus: text("paymentStatus").notNull().default("unpaid"), // unpaid | pending | paid
    assignedTo: text("assignedTo").references(() => user.id, { onDelete: "set null" }),
    notes: text("notes"),
    legalHold: boolean("legalHold").notNull().default(false),
    // Relances d'un brouillon non payé (cron quotidien, J+1 puis J+3) : nombre envoyé et date du dernier.
    draftReminderCount: integer("draftReminderCount").notNull().default(0),
    draftReminderSentAt: timestamp("draftReminderSentAt"),
    // Formule et options choisies, montants figés au moment du choix (lot D) : recalculés
    // côté serveur tant que la demande est un brouillon non payé, puis jamais modifiés.
    offerId: integer("offerId").references((): AnyPgColumn => documentOffer.id, { onDelete: "set null" }),
    pricing: jsonb("pricing").$type<PricingSnapshot>(),
    servicesAmount: integer("servicesAmount").notNull().default(0),
    optionsAmount: integer("optionsAmount").notNull().default(0),
    feesAmount: integer("feesAmount").notNull().default(0),
    totalAmount: integer("totalAmount").notNull().default(0),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    index("request_user_id_idx").on(table.userId),
    index("request_status_idx").on(table.status),
    index("request_assigned_to_idx").on(table.assignedTo),
    check(
      "request_status_check",
      sql`${table.status} in ('draft', 'awaiting_documents', 'submitted', 'in_review', 'need_info', 'completed', 'rejected')`
    ),
    check("request_payment_status_check", sql`${table.paymentStatus} in ('unpaid', 'pending', 'paid')`),
    check(
      "request_amounts_check",
      sql`${table.servicesAmount} >= 0 and ${table.optionsAmount} >= 0 and ${table.feesAmount} >= 0 and ${table.totalAmount} = ${table.servicesAmount} + ${table.optionsAmount} + ${table.feesAmount}`
    ),
  ]
)

// Préférences d'e-mails non transactionnels (relances des brouillons). Créée à la première
// relance ; `unsubscribeToken` sert au lien de désinscription en un clic (jamais l'id du compte).
export const emailPreference = pgTable("email_preference", {
  userId: text("userId")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  unsubscribeToken: uuid("unsubscribeToken").notNull().defaultRandom().unique(),
  draftRemindersOptOutAt: timestamp("draftRemindersOptOutAt"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

// Demande de suppression de compte (lot H) : confirmée par mot de passe, puis par le lien
// reçu par e-mail. Seule l'empreinte SHA-256 du jeton est stockée ; usage unique, 1 heure.
export const accountDeletionRequest = pgTable("account_deletion_request", {
  userId: text("userId")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  tokenHash: text("tokenHash").notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
})

// Submitted values for each field of a request (text or file).
// fieldId n'a pas de clé étrangère : des valeurs historiques pointent vers des
// champs supprimés avant l'archivage (audit B5).
export const requestValue = pgTable(
  "request_value",
  {
    id: serial("id").primaryKey(),
    // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    requestId: integer("requestId")
      .notNull()
      .references(() => request.id, { onDelete: "cascade" }),
    fieldId: integer("fieldId").notNull(),
    fieldKey: text("fieldKey").notNull(),
    // Rang de l'élément pour un champ de bloc répétable (0, 1, …) ; null hors bloc.
    itemIndex: integer("itemIndex"),
    value: text("value"),
    fileUrl: text("fileUrl"),
    fileName: text("fileName"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => [
    index("request_value_request_id_idx").on(table.requestId),
    unique("request_value_field_item_unique").on(table.requestId, table.fieldId, table.itemIndex).nullsNotDistinct(),
    check("request_value_item_index_check", sql`${table.itemIndex} is null or ${table.itemIndex} >= 0`),
  ]
)

// Activity log / status history for a request.
export const requestEvent = pgTable(
  "request_event",
  {
    id: serial("id").primaryKey(),
    requestId: integer("requestId")
      .notNull()
      .references(() => request.id, { onDelete: "cascade" }),
    actorId: text("actorId").notNull(),
    actorName: text("actorName"),
    type: text("type").notNull(),
    message: text("message"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => [index("request_event_request_id_idx").on(table.requestId)]
)

// Documents finaux déposés par le personnel et téléchargés par le client (statuts, RCCM…).
// Retrait = archivage (archivedAt) : jamais de suppression silencieuse. Le blob vit sous
// deliverables/{publicId de la demande}/ ; seule la tâche de conservation le supprime.
export const requestDeliverable = pgTable(
  "request_deliverable",
  {
    id: serial("id").primaryKey(),
    // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    requestId: integer("requestId")
      .notNull()
      .references(() => request.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    fileUrl: text("fileUrl").notNull(),
    fileName: text("fileName").notNull(),
    contentType: text("contentType").notNull(),
    size: integer("size").notNull(),
    uploadedBy: text("uploadedBy").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    archivedAt: timestamp("archivedAt"),
    archivedBy: text("archivedBy").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    index("request_deliverable_request_id_idx").on(table.requestId),
    check("request_deliverable_size_check", sql`${table.size} >= 0`),
  ]
)

/** Pièce jointe d'un message (blob vérifié). Réservé : pas encore de pièces jointes en V1. */
export type RequestMessageAttachment = {
  fileUrl: string
  fileName: string
  contentType: string
  size: number
}

/** Longueur maximale d'un message (texte brut). */
export const REQUEST_MESSAGE_MAX_LENGTH = 5000

// Messagerie entre le client et le personnel sur une demande (A3). Texte brut, jamais rendu
// en HTML. L'auteur marque son propre côté comme lu à l'envoi : readByClientAt pour un
// message du client, readByStaffAt pour un message du personnel.
export const requestMessage = pgTable(
  "request_message",
  {
    id: serial("id").primaryKey(),
    // Identifiant exposé (l'id interne reste privé).
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    requestId: integer("requestId")
      .notNull()
      .references(() => request.id, { onDelete: "cascade" }),
    authorId: text("authorId").references(() => user.id, { onDelete: "set null" }),
    authorRole: text("authorRole").notNull(), // client | agent | admin (au moment de l'envoi)
    body: text("body").notNull(),
    attachments: jsonb("attachments").$type<RequestMessageAttachment[]>().notNull().default([]),
    readByClientAt: timestamp("readByClientAt"),
    readByStaffAt: timestamp("readByStaffAt"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => [
    index("request_message_request_id_idx").on(table.requestId, table.createdAt),
    // Compteur de non-lus du personnel : messages de clients pas encore lus.
    index("request_message_unread_staff_idx")
      .on(table.requestId)
      .where(sql`${table.authorRole} = 'client' and ${table.readByStaffAt} is null`),
    check("request_message_author_role_check", sql`${table.authorRole} in ('client', 'agent', 'admin')`),
    check(
      "request_message_body_check",
      sql`char_length(${table.body}) between 1 and ${sql.raw(String(REQUEST_MESSAGE_MAX_LENGTH))}`
    ),
  ]
)

// Dernier e-mail « nouveau message » envoyé par demande et destinataire : au plus un toutes
// les 30 minutes (lib/messages.ts).
export const requestMessageNotification = pgTable(
  "request_message_notification",
  {
    requestId: integer("requestId")
      .notNull()
      .references(() => request.id, { onDelete: "cascade" }),
    recipientId: text("recipientId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lastSentAt: timestamp("lastSentAt").notNull(),
  },
  (table) => [primaryKey({ columns: [table.requestId, table.recipientId] })]
)

// Companies registered or managed on the platform.
export const company = pgTable(
  "company",
  {
    id: serial("id").primaryKey(),
    // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    userId: text("userId")
      .notNull()
      .references(() => user.id),
    name: text("name").notNull(),
    legalForm: text("legalForm").notNull(), // SARL, SUARL, SAS, Établissement, SA, GIE
    rccm: text("rccm"),
    ifu: text("ifu"),
    capital: integer("capital").default(0),
    address: text("address"),
    city: text("city").default("Cotonou"),
    country: text("country").notNull().default("BJ"),
    status: text("status").notNull().default("active"), // in_creation | active | dissolved
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    index("company_user_id_idx").on(table.userId),
  ]
)

// Payment transactions (FedaPay, Mobile Money, Card)
export const payment = pgTable(
  "payment",
  {
    id: serial("id").primaryKey(),
    reference: text("reference").notNull().unique(),
    userId: text("userId")
      .notNull()
      .references(() => user.id),
    requestId: integer("requestId").references(() => request.id, { onDelete: "set null" }),
    subscriptionId: integer("subscriptionId").references(() => subscription.id, { onDelete: "set null" }),
    amount: integer("amount").notNull(), // in XOF
    currency: text("currency").notNull().default("XOF"),
    provider: text("provider").notNull().default("fedapay"),
    transactionId: text("transactionId"), // External FedaPay Transaction ID
    paymentUrl: text("paymentUrl"),
    status: text("status").notNull().default("pending"), // pending | approved | declined | canceled
    mode: text("mode"), // mtm, moov, card, etc.
    legalHold: boolean("legalHold").notNull().default(false),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    index("payment_user_id_idx").on(table.userId),
    index("payment_transaction_id_idx").on(table.transactionId),
    index("payment_subscription_id_idx").on(table.subscriptionId),
    index("payment_request_id_idx").on(table.requestId),
    check("payment_status_check", sql`${table.status} in ('pending', 'approved', 'declined', 'canceled')`),
    check("payment_amount_check", sql`${table.amount} >= 0`),
  ]
)

// Compteur des numéros de reçu, un par année : incrémenté dans la transaction du
// paiement (verrou de ligne), donc sans trou ni doublon.
export const invoiceCounter = pgTable("invoice_counter", {
  year: integer("year").primaryKey(),
  last: integer("last").notNull().default(0),
})

/** Ligne d'un reçu. Montants en XOF, tels qu'encaissés (TTC). */
export type InvoiceLine = {
  kind: "service" | "legal_fee" | "option" | "subscription"
  label: string
  quantity: number
  unitAmount: number
  amount: number
}

/** Coordonnées de l'émetteur, figées au moment de l'émission. */
export type InvoiceIssuer = {
  legalName: string
  rccm: string | null
  ifu: string | null
  address: string | null
  email: string | null
  phone: string | null
}

// Reçu (puis facture normalisée e-MECeF, décision D2) émis pour chaque paiement approuvé.
// Pièce comptable : les données client sont un instantané, jamais relues ensuite.
export const invoice = pgTable(
  "invoice",
  {
    id: serial("id").primaryKey(),
    // Identifiant exposé dans les URL (l'id interne reste privé).
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    number: text("number").notNull().unique(), // LDB-2026-000123
    // Supprimé avec le paiement par la tâche de conservation (10 ans).
    paymentId: integer("paymentId")
      .notNull()
      .unique()
      .references(() => payment.id, { onDelete: "cascade" }),
    userId: text("userId")
      .notNull()
      .references(() => user.id),
    requestId: integer("requestId").references(() => request.id, { onDelete: "set null" }),
    subscriptionId: integer("subscriptionId").references(() => subscription.id, { onDelete: "set null" }),
    customerName: text("customerName").notNull(),
    customerEmail: text("customerEmail").notNull(),
    customerCompany: text("customerCompany"),
    customerIfu: text("customerIfu"),
    customerAddress: text("customerAddress"),
    issuer: jsonb("issuer").$type<InvoiceIssuer>().notNull(),
    lines: jsonb("lines").$type<InvoiceLine[]>().notNull(),
    currency: text("currency").notNull().default("XOF"),
    subtotal: integer("subtotal").notNull(), // hors taxes
    taxRate: integer("taxRate").notNull().default(0), // pourcentage (18 = TVA 18 %)
    taxAmount: integer("taxAmount").notNull().default(0),
    total: integer("total").notNull(), // = montant encaissé
    paymentReference: text("paymentReference").notNull(),
    paymentMode: text("paymentMode"),
    paidAt: timestamp("paidAt").notNull(),
    issuedAt: timestamp("issuedAt").notNull().defaultNow(),
    // e-MECeF (DGI) : renseignés quand la facture normalisée sera activée (D2).
    mecefCode: text("mecefCode"),
    mecefQrCode: text("mecefQrCode"),
    mecefSignedAt: timestamp("mecefSignedAt"),
  },
  (table) => [
    index("invoice_user_id_idx").on(table.userId),
    index("invoice_request_id_idx").on(table.requestId),
    index("invoice_subscription_id_idx").on(table.subscriptionId),
    check("invoice_amounts_check", sql`${table.subtotal} >= 0 and ${table.taxAmount} >= 0 and ${table.total} = ${table.subtotal} + ${table.taxAmount}`),
    check("invoice_tax_rate_check", sql`${table.taxRate} >= 0 and ${table.taxRate} <= 100`),
  ]
)

// Audit log for security & compliance
export const auditLog = pgTable(
  "audit_log",
  {
    id: serial("id").primaryKey(),
    actorId: text("actorId").notNull(),
    actorName: text("actorName"),
    actorRole: text("actorRole").notNull(),
    action: text("action").notNull(), // e.g. "USER_ROLE_UPDATED", "DOCUMENT_SUBMITTED", "PAYMENT_RECEIVED"
    entityType: text("entityType").notNull(), // "user", "request", "company", "payment"
    entityId: text("entityId"),
    details: text("details"), // JSON or string
    ipAddress: text("ipAddress"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => [
    index("audit_log_entity_idx").on(table.entityType, table.entityId),
    index("audit_log_created_at_idx").on(table.createdAt),
    index("audit_log_action_idx").on(table.action),
  ]
)

// Legal document templates (statuts, contrats, PV)
export type TemplateField = { key: string; label: string; placeholder?: string }

export const legalTemplate = pgTable(
  "legal_template",
  {
    id: serial("id").primaryKey(),
    // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    title: text("title").notNull(),
    category: text("category").notNull(), // "Statuts", "Contrats", "Procès-verbaux", "Conformité"
    categoryId: integer("categoryId").references(() => contentCategory.id, { onDelete: "restrict" }),
    description: text("description"),
    fields: jsonb("fields").$type<TemplateField[]>(), // champs à remplir ; {{key}} dans content
    content: text("content").notNull(), // texte brut avec marqueurs {{key}} et {{date}}
    isFree: boolean("isFree").notNull().default(true),
    price: integer("price").notNull().default(0),
    published: boolean("published").notNull().default(true),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [check("legal_template_price_check", sql`${table.price} >= 0`)]
)

/** Format du fichier produit pour un acte. */
export const ACT_FORMATS = ["docx", "pdf"] as const
export type ActFormat = (typeof ACT_FORMATS)[number]

// Modèles d'actes rattachés à une démarche (lot E1) : générés depuis les réponses d'une
// demande. `mapping` : marqueur du modèle → clé d'un champ ou d'un bloc du questionnaire.
export const documentTypeTemplate = pgTable(
  "document_type_template",
  {
    id: serial("id").primaryKey(),
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    documentTypeId: integer("documentTypeId")
      .notNull()
      .references(() => documentType.id, { onDelete: "cascade" }),
    templateId: integer("templateId")
      .notNull()
      .references(() => legalTemplate.id, { onDelete: "restrict" }),
    label: text("label").notNull(),
    format: text("format").notNull().default("docx"),
    mapping: jsonb("mapping").$type<Record<string, string>>().notNull().default({}),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sortOrder").notNull().default(0),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("document_type_template_unique_idx").on(table.documentTypeId, table.templateId),
    check("document_type_template_format_check", sql`${table.format} in ('docx', 'pdf')`),
  ]
)

/** Valeur restée vide dans un acte généré, rendue `placeholder` (« [Libellé] »). */
export type RequestActMissing = { marker: string; label: string; placeholder: string }

// Actes générés pour une demande (lot E1) : brouillon relu et modifié par le personnel,
// jamais visible du client, puis publié comme document final (request_deliverable).
export const requestAct = pgTable(
  "request_act",
  {
    id: serial("id").primaryKey(),
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    requestId: integer("requestId")
      .notNull()
      .references(() => request.id, { onDelete: "cascade" }),
    documentTemplateId: integer("documentTemplateId").references(() => documentTypeTemplate.id, { onDelete: "set null" }),
    templateId: integer("templateId").references(() => legalTemplate.id, { onDelete: "set null" }),
    label: text("label").notNull(),
    format: text("format").notNull().default("docx"),
    content: text("content").notNull(),
    missing: jsonb("missing").$type<RequestActMissing[]>().notNull().default([]),
    status: text("status").notNull().default("draft"), // draft | published
    deliverableId: integer("deliverableId").references(() => requestDeliverable.id, { onDelete: "set null" }),
    generatedBy: text("generatedBy").references(() => user.id, { onDelete: "set null" }),
    updatedBy: text("updatedBy").references(() => user.id, { onDelete: "set null" }),
    publishedBy: text("publishedBy").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
    publishedAt: timestamp("publishedAt"),
  },
  (table) => [
    index("request_act_request_id_idx").on(table.requestId),
    // Un seul brouillon par modèle et par demande.
    uniqueIndex("request_act_one_draft_idx")
      .on(table.requestId, table.documentTemplateId)
      .where(sql`${table.status} = 'draft'`),
    check("request_act_status_check", sql`${table.status} in ('draft', 'published')`),
    check("request_act_format_check", sql`${table.format} in ('docx', 'pdf')`),
  ]
)

// Legal advice & consultation tickets
export const legalAdvice = pgTable(
  "legal_advice",
  {
  id: serial("id").primaryKey(),
  // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
  publicId: uuid("publicId").notNull().defaultRandom().unique(),
  userId: text("userId")
    .notNull()
    .references(() => user.id),
  subject: text("subject").notNull(),
  category: text("category").notNull().default("Question Juridique"),
  description: text("description").notNull(),
  status: text("status").notNull().default("pending"), // pending | assigned | answered | closed
  assignedAgentId: text("assignedAgentId").references(() => user.id, { onDelete: "set null" }),
  response: text("response"),
  answeredBy: text("answeredBy").references(() => user.id, { onDelete: "set null" }),
  answeredAt: timestamp("answeredAt"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    index("legal_advice_user_id_idx").on(table.userId),
    index("legal_advice_status_idx").on(table.status),
    check("legal_advice_status_check", sql`${table.status} in ('pending', 'assigned', 'answered', 'closed')`),
  ]
)

// Corporate & Legal obligations calendar/tracking
export const obligation = pgTable(
  "obligation",
  {
    id: serial("id").primaryKey(),
    // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    companyId: integer("companyId")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    dueDate: timestamp("dueDate").notNull(),
    category: text("category").notNull().default("Fiscale"), // Fiscale | Sociale | Juridique
    // pending | completed ; « en retard » se déduit de dueDate.
    status: text("status").notNull().default("pending"),
    completedAt: timestamp("completedAt"),
    reminderSentAt: timestamp("reminderSentAt"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    index("obligation_company_id_idx").on(table.companyId),
    index("obligation_due_date_idx").on(table.dueDate),
  ]
)

// Corporate Subscriptions (Secrétariat Juridique / Pack Entreprise)
export const subscription = pgTable(
  "subscription",
  {
    id: serial("id").primaryKey(),
    // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    companyId: integer("companyId")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("userId")
      .notNull()
      .references(() => user.id),
    plan: text("plan").notNull(), // "starter" | "pro" | "enterprise"
    status: text("status").notNull().default("pending"), // pending | active | canceled | expired
    price: integer("price").notNull().default(0), // XOF per month
    startDate: timestamp("startDate").notNull().defaultNow(),
    endDate: timestamp("endDate"),
    // Résiliation : l'abonnement reste actif jusqu'à endDate puis passe en canceled.
    canceledAt: timestamp("canceledAt"),
    reminderSentAt: timestamp("reminderSentAt"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => [
    index("subscription_company_id_idx").on(table.companyId),
    // Droits du client (lib/entitlements.ts) : abonnements actifs d'un utilisateur.
    index("subscription_user_id_status_idx").on(table.userId, table.status),
    uniqueIndex("subscription_one_pending_per_company_idx")
      .on(table.companyId)
      .where(sql`${table.status} = 'pending'`),
    check("subscription_status_check", sql`${table.status} in ('pending', 'active', 'canceled', 'expired')`),
    check("subscription_price_check", sql`${table.price} >= 0`),
  ]
)

// Resources & Blog articles
export const resourceArticle = pgTable("resource_article", {
  id: serial("id").primaryKey(),
  // Identifiant exposé dans les URL et reçu par les actions (l'id interne reste privé).
  publicId: uuid("publicId").notNull().defaultRandom().unique(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  category: text("category").notNull(), // "Guides", "Droit des Sociétés", "Fiscalité", "OHADA"
  categoryId: integer("categoryId").references(() => contentCategory.id, { onDelete: "restrict" }),
  summary: text("summary"),
  content: text("content").notNull(),
  country: text("country").notNull().default("BJ"),
  published: boolean("published").notNull().default(true),
  // Suppression = archivage : l'article sort des listes et de /ressources mais reste en base (récupérable).
  archivedAt: timestamp("archivedAt"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
})

// Témoignages publiés sur l'accueil (lot F3) : réels uniquement, saisis par un admin avec la
// trace du consentement de l'auteur. Retrait du consentement = suppression de la ligne.
export const testimonial = pgTable(
  "testimonial",
  {
    id: serial("id").primaryKey(),
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    authorName: text("authorName").notNull(),
    // Qualité affichée sous le nom (« Gérante d'une SARL, Cotonou »).
    authorDetail: text("authorDetail"),
    content: text("content").notNull(),
    // Démarche concernée (facultative) : le témoignage peut aussi s'afficher sur sa page.
    documentTypeId: integer("documentTypeId").references(() => documentType.id, { onDelete: "set null" }),
    // Consentement écrit de l'auteur à la publication : date et preuve (e-mail, formulaire…).
    consentAt: timestamp("consentAt").notNull(),
    consentProof: text("consentProof").notNull(),
    published: boolean("published").notNull().default(false),
    sortOrder: integer("sortOrder").notNull().default(0),
    createdBy: text("createdBy").notNull(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [index("testimonial_published_idx").on(table.published, table.sortOrder)]
)

// Équipe présentée sur « Qui sommes-nous » (lot F3) : juristes identifiés.
export const teamMember = pgTable(
  "team_member",
  {
    id: serial("id").primaryKey(),
    publicId: uuid("publicId").notNull().defaultRandom().unique(),
    name: text("name").notNull(),
    // Fonction affichée (« Juriste, droit des affaires »).
    title: text("title").notNull(),
    // Titres vérifiables (diplôme, inscription à un barreau, années d'exercice…).
    credentials: text("credentials"),
    bio: text("bio"),
    published: boolean("published").notNull().default(false),
    sortOrder: integer("sortOrder").notNull().default(0),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [index("team_member_published_idx").on(table.published, table.sortOrder)]
)
