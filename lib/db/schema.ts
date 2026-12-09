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
} from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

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
  price: integer("price").notNull().default(0), // in XOF
  active: boolean("active").notNull().default(true),
  country: text("country").notNull().default("BJ"),
  createdBy: text("createdBy").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [check("document_type_price_check", sql`${table.price} >= 0`)]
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
    label: text("label").notNull(),
    fieldKey: text("fieldKey").notNull(),
    fieldType: text("fieldType").notNull().default("text"),
    required: boolean("required").notNull().default(true),
    options: jsonb("options").$type<string[]>(), // options d'une liste déroulante
    helpText: text("helpText"),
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
      sql`${table.fieldType} in ('text', 'textarea', 'date', 'number', 'select', 'file')`
    ),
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
    paymentStatus: text("paymentStatus").notNull().default("unpaid"), // unpaid | pending | paid
    assignedTo: text("assignedTo").references(() => user.id, { onDelete: "set null" }),
    notes: text("notes"),
    legalHold: boolean("legalHold").notNull().default(false),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  },
  (table) => [
    index("request_user_id_idx").on(table.userId),
    index("request_status_idx").on(table.status),
    index("request_assigned_to_idx").on(table.assignedTo),
    check(
      "request_status_check",
      sql`${table.status} in ('draft', 'submitted', 'in_review', 'need_info', 'completed', 'rejected')`
    ),
    check("request_payment_status_check", sql`${table.paymentStatus} in ('unpaid', 'pending', 'paid')`),
  ]
)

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
    value: text("value"),
    fileUrl: text("fileUrl"),
    fileName: text("fileName"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
  },
  (table) => [index("request_value_request_id_idx").on(table.requestId)]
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
