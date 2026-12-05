import { and, eq, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  contentCategory,
  documentType,
  documentField,
  resourceArticle,
  legalTemplate,
} from "@/lib/db/schema"
import type { CategoryDomain } from "@/lib/categories"

/** Identifiant de la catégorie (créée si besoin). Pas de lib/category-store ici : il est server-only. */
async function categoryId(domain: CategoryDomain, name: string) {
  await db.insert(contentCategory).values({ domain, name }).onConflictDoNothing()
  const [row] = await db
    .select({ id: contentCategory.id })
    .from(contentCategory)
    .where(and(eq(contentCategory.domain, domain), sql`lower(${contentCategory.name}) = lower(${name})`))
    .limit(1)
  return row.id
}

/** Ajoute `categoryId` à des lignes qui portent déjà leur catégorie en texte. */
async function withCategoryIds<T extends { category: string }>(domain: CategoryDomain, rows: T[]) {
  return Promise.all(rows.map(async (row) => ({ ...row, categoryId: await categoryId(domain, row.category) })))
}

export async function seedDatabase() {
  console.log("Seeding database...")

  // Seed Document Types
  const [creation] = await db
    .insert(documentType)
    .values({
      name: "Création d'Entreprise (SARL / SUARL / Établissement)",
      slug: "creation-entreprise",
      description: "Pack complet d'immatriculation au RCCM, obtention du N° IFU, déclaration d'établissement et affichage légal.",
      category: "Création d'entreprise",
      categoryId: await categoryId("document_type", "Création d'entreprise"),
      price: 50000,
      createdBy: "system",
    })
    .onConflictDoNothing({ target: documentType.slug })
    .returning()

  await db
    .insert(documentType)
    .values({
      name: "Casier Judiciaire (Bulletin n°3)",
      slug: "casier-judiciaire",
      description: "Extrait du casier judiciaire délivré par le Ministère de la Justice du Bénin.",
      category: "Administratif",
      categoryId: await categoryId("document_type", "Administratif"),
      price: 5000,
      createdBy: "system",
    })
    .onConflictDoNothing({ target: documentType.slug })

  if (creation) {
    // Fields for creation
    await db.insert(documentField).values([
      {
        documentTypeId: creation.id,
        label: "Dénomination sociale de la société",
        fieldKey: "company_name",
        fieldType: "text",
        required: true,
        sortOrder: 1,
      },
      {
        documentTypeId: creation.id,
        label: "Forme Juridique retenue",
        fieldKey: "legal_form",
        fieldType: "select",
        options: ["Établissement", "SUARL", "SARL", "SAS", "SA"],
        required: true,
        sortOrder: 2,
      },
      {
        documentTypeId: creation.id,
        label: "Montant du Capital Social (FCFA)",
        fieldKey: "capital_amount",
        fieldType: "number",
        required: true,
        sortOrder: 3,
      },
      {
        documentTypeId: creation.id,
        label: "Copie de la pièce d'identité du gérant (CIP/Passeport)",
        fieldKey: "identity_doc",
        fieldType: "file",
        required: true,
        sortOrder: 4,
      },
    ])
  }

  // Seed Resources (Markdown : le HTML n'est pas interprété)
  const existingArticles = await db.select().from(resourceArticle).limit(1)
  if (existingArticles.length === 0) {
    await db.insert(resourceArticle).values(
      await withCategoryIds("resource_article", [
      {
        title: "Comment créer sa SARL au Bénin en 2026 : le guide complet",
        slug: "guide-creation-sarl-benin",
        category: "Guides pratiques",
        summary: "Les étapes, pièces à fournir et délais pour immatriculer votre société au guichet unique de l'APIEX.",
        content: `## 1. Choix du nom et vérification de la disponibilité

Avant d'immatriculer votre SARL, choisissez une dénomination sociale disponible auprès de l'APIEX.

## 2. Constitution du capital social

Le capital minimum n'est plus fixé à un montant élevé, mais il doit rester adapté aux besoins de votre activité.

## 3. Dépôt du dossier à l'APIEX

Fournissez :

- les pièces d'identité des associés ;
- les statuts signés ;
- le formulaire unique d'immatriculation.`,
      },
      {
        title: "Comprendre la Taxe Professionnelle Synthétique (TPS)",
        slug: "comprendre-tps-fiscalite-benin",
        category: "Fiscalité",
        summary: "Qui est assujetti à la TPS au Bénin, quels taux s'appliquent et quelles sont les échéances ?",
        content: `## 1. Champ d'application

La TPS s'applique aux petites entreprises dont le chiffre d'affaires annuel est inférieur à 50 000 000 FCFA.

## 2. Modalités

Elle remplace plusieurs impôts (impôt sur les bénéfices, patente…) par un paiement unique et simplifié.`,
      },
      {
        title: "Droit OHADA : les obligations annuelles des gérants de SARL",
        slug: "obligations-annuelles-gerants-sarl-ohada",
        category: "Droit OHADA",
        summary: "Approbation des comptes, assemblée générale ordinaire et dépôt des états financiers : ce que la loi exige.",
        content: `## 1. Tenue de l'assemblée générale ordinaire (AGO)

Dans les **6 mois** suivant la clôture de l'exercice, le gérant convoque les associés pour approuver les comptes.

## 2. Dépôt des états financiers au RCCM

Le procès-verbal d'AGO et les états financiers sont déposés au greffe pour rester en conformité.`,
      },
    ]))
  }

  // Seed Legal Templates
  const existingTemplates = await db.select().from(legalTemplate).limit(1)
  if (existingTemplates.length === 0) {
    await db.insert(legalTemplate).values(
      await withCategoryIds("legal_template", [
      {
        title: "Statuts constitutifs SARL / SUARL (OHADA)",
        category: "Statuts",
        description: "Modèle complet de statuts conforme au droit des sociétés commerciales OHADA applicable au Bénin.",
        fields: [
          { key: "companyName", label: "Dénomination sociale", placeholder: "Ex : AFRIQUE TECH SARL" },
          { key: "managerName", label: "Nom et prénom du gérant", placeholder: "Ex : Koffi Mensah" },
          { key: "capital", label: "Capital social (FCFA)", placeholder: "Ex : 1 000 000" },
          { key: "address", label: "Siège social", placeholder: "Ex : Cotonou, quartier Haie Vive" },
          { key: "activity", label: "Objet social", placeholder: "Ex : Prestations de services informatiques" },
        ],
        content: `STATUTS CONSTITUTIFS DE LA SOCIÉTÉ

ARTICLE 1 : FORME JURIDIQUE
Il est formé entre le(s) soussigné(s) une Société à Responsabilité Limitée régie par l'Acte Uniforme OHADA relatif au droit des sociétés commerciales.

ARTICLE 2 : DÉNOMINATION SOCIALE
La société prend la dénomination sociale de : {{companyName}}.

ARTICLE 3 : SIÈGE SOCIAL
Le siège social est fixé à : {{address}}.

ARTICLE 4 : OBJET SOCIAL
La société a pour objet en République du Bénin et à l'étranger : {{activity}}.

ARTICLE 5 : CAPITAL SOCIAL
Le capital social est fixé à la somme de {{capital}} FCFA, divisé en parts sociales souscrites en totalité.

ARTICLE 6 : GÉRANCE
La société est administrée et gérée par M./Mme {{managerName}}, nommé(e) en qualité de premier gérant.

Fait à Cotonou, le {{date}}.`,
        isFree: true,
        price: 0,
      },
      {
        title: "Contrat de prestation de services",
        category: "Contrats",
        description: "Contrat cadre de prestation de services entre entreprises ou prestataires indépendants.",
        fields: [
          { key: "providerName", label: "Prestataire", placeholder: "Ex : BENIN CONSULTING" },
          { key: "clientName", label: "Client", placeholder: "Ex : SOGECOM SA" },
          { key: "serviceScope", label: "Description de la prestation", placeholder: "Ex : Développement d'un site e-commerce" },
          { key: "price", label: "Montant total (FCFA)", placeholder: "Ex : 500 000" },
        ],
        content: `CONTRAT DE PRESTATION DE SERVICES

ENTRE LES SOUSSIGNÉS :
Le Prestataire : {{providerName}}
Et
Le Client : {{clientName}}

ARTICLE 1 : OBJET DU CONTRAT
Le Prestataire s'engage à exécuter pour le Client la prestation suivante : {{serviceScope}}.

ARTICLE 2 : PRIX ET MODALITÉS DE PAIEMENT
Le montant convenu pour la réalisation de cette prestation est de {{price}} FCFA TTC.

ARTICLE 3 : LOI APPLICABLE
Le présent contrat est soumis au droit des obligations et au droit commercial OHADA en République du Bénin.

Fait à Cotonou, le {{date}}.`,
        isFree: true,
        price: 0,
      },
      {
        title: "Procès-verbal d'assemblée générale ordinaire annuelle",
        category: "Procès-verbaux",
        description: "PV d'approbation des comptes de l'exercice et d'affectation du résultat (SARL).",
        fields: [
          { key: "companyName", label: "Dénomination sociale" },
          { key: "fiscalYear", label: "Exercice clos le", placeholder: "Ex : 31 décembre 2025" },
          { key: "result", label: "Résultat de l'exercice (FCFA)", placeholder: "Ex : 2 500 000" },
          { key: "allocation", label: "Affectation du résultat", placeholder: "Ex : report à nouveau" },
        ],
        content: `PROCÈS-VERBAL DE L'ASSEMBLÉE GÉNÉRALE ORDINAIRE ANNUELLE

Société : {{companyName}}

Les associés se sont réunis en assemblée générale ordinaire afin de statuer sur les comptes de l'exercice clos le {{fiscalYear}}.

PREMIÈRE RÉSOLUTION — APPROBATION DES COMPTES
L'assemblée approuve les comptes de l'exercice faisant apparaître un résultat de {{result}} FCFA.

DEUXIÈME RÉSOLUTION — AFFECTATION DU RÉSULTAT
L'assemblée décide d'affecter le résultat comme suit : {{allocation}}.

TROISIÈME RÉSOLUTION — POUVOIRS
Tous pouvoirs sont donnés au gérant pour accomplir les formalités de dépôt au RCCM.

Fait à Cotonou, le {{date}}.`,
        isFree: false,
        price: 10000,
      },
    ]))
  }

  console.log("Database seeded successfully!")
}
