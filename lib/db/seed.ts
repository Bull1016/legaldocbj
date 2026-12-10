import { and, eq, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  contentCategory,
  documentType,
  documentFee,
  documentField,
  documentOffer,
  documentOption,
  documentFieldGroup,
  documentStep,
  documentTypeTemplate,
  resourceArticle,
  legalTemplate,
} from "@/lib/db/schema"
import type { CategoryDomain } from "@/lib/categories"
import { CATALOG_SEED, type SeedService } from "@/lib/db/seed-catalog"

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
      category: "Créer",
      categoryId: await categoryId("document_type", "Créer"),
      sortOrder: 10,
      tagline: "Votre SARL, SUARL ou entreprise individuelle immatriculée, statuts rédigés par un juriste.",
      delayLabel: "72 heures à 10 jours ouvrés selon la formule",
      includes: [
        "Statuts rédigés sur mesure (formules Standard et Express)",
        "Dépôt du dossier auprès de l'APIEx",
        "RCCM et IFU transmis dans votre espace",
        "Échanges avec votre juriste",
      ],
      faq: [
        {
          question: "Faut-il un capital minimum pour une SARL ?",
          answer: "L'Acte uniforme OHADA révisé laisse le montant libre pour la SARL au Bénin ; votre juriste vous conseille un montant adapté à votre activité.",
        },
        {
          question: "Dois-je créer un compte pour commencer ?",
          answer: "Non. Vous répondez au questionnaire sans compte ; le compte et le paiement viennent à la fin, avant le dépôt des pièces.",
        },
      ],
      seoTitle: "Créer une SARL ou SUARL au Bénin en ligne",
      // Prix d'appel : formule Essentiel, frais légaux compris (voir seedCompanyCreationOffers).
      price: 52000,
      createdBy: "system",
    })
    .onConflictDoNothing({ target: documentType.slug })
    .returning()

  const [casier] = await db
    .insert(documentType)
    .values({
      name: "Casier Judiciaire (Bulletin n°3)",
      slug: "casier-judiciaire",
      description: "Extrait du casier judiciaire délivré par le Ministère de la Justice du Bénin.",
      category: "Particuliers",
      categoryId: await categoryId("document_type", "Particuliers"),
      sortOrder: 10,
      tagline: "Votre bulletin n°3 demandé en ligne, sans file d'attente.",
      delayLabel: "3 à 5 jours ouvrés",
      includes: ["Vérification de votre demande", "Dépôt et retrait du bulletin", "Document disponible dans votre espace"],
      price: 5000,
      createdBy: "system",
    })
    .onConflictDoNothing({ target: documentType.slug })
    .returning()

  if (creation) {
    await seedCompanyCreationQuestionnaire(creation.id)
    await seedCompanyCreationOffers(creation.id)
  }
  if (casier) {
    await db.insert(documentOffer).values({ documentTypeId: casier.id, key: "standard", name: "Standard", price: 5000, highlight: true })
  }

  // Catalogue de démonstration (lot F1) : à valider par un juriste avant publication.
  for (const service of CATALOG_SEED) await seedCatalogService(service)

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

  // Après la bibliothèque : ses modèles ne sont créés que si la table est vide.
  if (creation) await seedCompanyCreationActs(creation.id)

  console.log("Database seeded successfully!")
}

/**
 * Questionnaire de démonstration d'une création de société : étapes, associés répétables,
 * conditions (apport en nature, gérant non associé). Contenu à faire valider par un juriste (D7).
 */
/**
 * Formules de démonstration (lot D). Montants indicatifs, à faire valider (honoraires) et à
 * vérifier auprès de l'APIEx (frais légaux) avant toute mise en production.
 */
async function seedCompanyCreationOffers(documentTypeId: number) {
  const apiex = { label: "Formalités de création (RCCM, IFU)", amount: 17000, payee: "APIEx" }
  const offers = [
    {
      key: "essentiel",
      name: "Essentiel",
      description: "Vous avez déjà vos statuts : nous nous occupons du dossier.",
      price: 35000,
      features: ["Vérification de votre dossier", "Dépôt auprès de l'APIEx", "RCCM et IFU transmis dans votre espace"],
      delayLabel: "10 jours ouvrés",
      highlight: false,
    },
    {
      key: "standard",
      name: "Standard",
      description: "Statuts rédigés sur mesure et dossier complet.",
      price: 50000,
      features: ["Statuts rédigés par un juriste", "Dépôt auprès de l'APIEx", "RCCM et IFU transmis dans votre espace", "Échanges illimités avec votre juriste"],
      delayLabel: "7 jours ouvrés",
      highlight: true,
    },
    {
      key: "express",
      name: "Express",
      description: "Tout le Standard, traité en priorité.",
      price: 75000,
      features: ["Tout le contenu de la formule Standard", "Dossier traité en priorité", "Annonce légale incluse"],
      delayLabel: "72 heures ouvrées",
      highlight: false,
    },
  ]
  for (const [index, offer] of offers.entries()) {
    const [row] = await db
      .insert(documentOffer)
      .values({ ...offer, documentTypeId, sortOrder: index * 10 })
      .returning({ id: documentOffer.id })
    await db.insert(documentFee).values({ ...apiex, offerId: row.id })
  }
  await db.insert(documentOption).values([
    {
      documentTypeId,
      key: "domiciliation",
      name: "Domiciliation du siège (12 mois)",
      description: "Une adresse à Cotonou pour votre siège social.",
      price: 30000,
      sortOrder: 0,
    },
    {
      documentTypeId,
      key: "annonce_legale",
      name: "Annonce légale",
      description: "Publication de l'avis de constitution dans un journal habilité.",
      price: 15000,
      offerKeys: ["essentiel", "standard"],
      sortOrder: 10,
    },
  ])
}

async function seedCompanyCreationQuestionnaire(documentTypeId: number) {
  const [societe, associes, gerance] = await db
    .insert(documentStep)
    .values([
      { documentTypeId, title: "La société", description: "Identité, forme et capital de la future société.", sortOrder: 10 },
      { documentTypeId, title: "Les associés", description: "Une fiche par associé, avec son apport.", sortOrder: 20 },
      { documentTypeId, title: "La gérance", description: "Qui dirigera la société.", sortOrder: 30 },
    ])
    .returning({ id: documentStep.id })

  const [associates] = await db
    .insert(documentFieldGroup)
    .values({
      documentTypeId,
      stepId: associes.id,
      key: "associes",
      label: "Associés",
      itemLabel: "Associé",
      minItems: 1,
      maxItems: 20,
      sortOrder: 10,
    })
    .returning({ id: documentFieldGroup.id })

  const inGroup = { stepId: associes.id, groupId: associates.id }
  await db.insert(documentField).values([
    { documentTypeId, stepId: societe.id, label: "Dénomination sociale de la société", fieldKey: "company_name", fieldType: "text", sortOrder: 10 },
    {
      documentTypeId,
      stepId: societe.id,
      label: "Forme juridique retenue",
      fieldKey: "legal_form",
      fieldType: "select",
      options: ["Établissement", "SUARL", "SARL", "SAS", "SA"],
      sortOrder: 20,
    },
    {
      documentTypeId,
      stepId: societe.id,
      label: "Montant du capital social",
      fieldKey: "capital_amount",
      fieldType: "amount",
      helpText: "Pas de minimum légal pour une SARL au Bénin (Acte uniforme OHADA révisé).",
      sortOrder: 30,
    },
    { documentTypeId, stepId: societe.id, label: "Adresse du siège social", fieldKey: "head_office", fieldType: "text", placeholder: "Ex : Cotonou, quartier Haie Vive", sortOrder: 40 },
    { documentTypeId, stepId: societe.id, label: "Activité principale", fieldKey: "activity", fieldType: "textarea", sortOrder: 50 },

    { documentTypeId, ...inGroup, label: "Nom et prénoms", fieldKey: "associate_name", fieldType: "text", sortOrder: 10 },
    { documentTypeId, ...inGroup, label: "Date de naissance", fieldKey: "associate_birthdate", fieldType: "date", sortOrder: 20 },
    { documentTypeId, ...inGroup, label: "Téléphone", fieldKey: "associate_phone", fieldType: "phone", sortOrder: 30 },
    { documentTypeId, ...inGroup, label: "Adresse e-mail", fieldKey: "associate_email", fieldType: "email", required: false, sortOrder: 40 },
    {
      documentTypeId,
      ...inGroup,
      label: "Nature de l'apport",
      fieldKey: "associate_contribution_type",
      fieldType: "radio",
      options: ["Numéraire", "Nature"],
      sortOrder: 50,
    },
    { documentTypeId, ...inGroup, label: "Montant de l'apport", fieldKey: "associate_contribution", fieldType: "amount", sortOrder: 60 },
    {
      documentTypeId,
      ...inGroup,
      label: "Description du bien apporté",
      fieldKey: "associate_in_kind_description",
      fieldType: "textarea",
      visibleIf: { fieldKey: "associate_contribution_type", operator: "equals", value: "Nature" },
      sortOrder: 70,
    },
    {
      documentTypeId,
      ...inGroup,
      label: "Pièce d'identité (CIP / passeport)",
      fieldKey: "associate_id_doc",
      fieldType: "file",
      // Pièce demandée après le paiement (D1, lot C) : la demande attend son dépôt.
      helpText: "Demandée après le paiement, une par associé.",
      phase: "documents",
      sortOrder: 80,
    },

    {
      documentTypeId,
      stepId: gerance.id,
      label: "Le gérant est-il l'un des associés ?",
      fieldKey: "manager_is_associate",
      fieldType: "radio",
      options: ["Oui", "Non"],
      sortOrder: 10,
    },
    {
      documentTypeId,
      stepId: gerance.id,
      label: "Nom et prénoms du gérant",
      fieldKey: "manager_name",
      fieldType: "text",
      visibleIf: { fieldKey: "manager_is_associate", operator: "equals", value: "Non" },
      sortOrder: 20,
    },
    {
      documentTypeId,
      stepId: gerance.id,
      label: "Téléphone du gérant",
      fieldKey: "manager_phone",
      fieldType: "phone",
      visibleIf: { fieldKey: "manager_is_associate", operator: "equals", value: "Non" },
      sortOrder: 30,
    },
    {
      documentTypeId,
      stepId: gerance.id,
      label: "Je certifie l'exactitude des informations fournies",
      fieldKey: "certification",
      fieldType: "checkbox",
      sortOrder: 40,
    },
  ])
}

/**
 * Modèles d'actes de démonstration (lot E1), à usage interne (non publiés dans la
 * bibliothèque), rattachés à la création de société. **Rédaction indicative, à faire
 * valider par un juriste avant toute utilisation réelle.**
 */
async function seedCompanyCreationActs(documentTypeId: number) {
  const category = await categoryId("legal_template", "Statuts")
  const disclaimer = "[Modèle de démonstration : texte à faire valider par un juriste avant usage]\n\n"
  const [statuts, souscription, nomination] = await db
    .insert(legalTemplate)
    .values([
      {
        title: "Statuts SARL / SUARL — génération des actes",
        category: "Statuts",
        categoryId: category,
        description: "Statuts générés depuis le questionnaire de création de société (usage interne).",
        published: false,
        content: `${disclaimer}STATUTS DE LA SOCIÉTÉ {{denomination|majuscules}}
{{forme}} au capital de {{capital|lettres}} francs CFA ({{capital}})
Siège social : {{siege}}

Les soussignés :
{{#associes}}
{{@numero}}. {{nom}}, né(e) le {{naissance}}
{{/associes}}

{{#forme=SUARL}}
ont établi ainsi qu'il suit les statuts d'une société à responsabilité limitée unipersonnelle (associé unique).
{{/forme}}
{{^forme=SUARL}}
ont établi ainsi qu'il suit les statuts d'une société à responsabilité limitée.
{{/forme}}

ARTICLE 1 : FORME
La société est régie par l'Acte uniforme OHADA relatif au droit des sociétés commerciales et du GIE.

ARTICLE 2 : DÉNOMINATION
La société a pour dénomination : {{denomination}}.

ARTICLE 3 : OBJET
La société a pour objet, en République du Bénin et à l'étranger : {{objet}}.

ARTICLE 4 : SIÈGE SOCIAL
Le siège social est fixé à : {{siege}}.

ARTICLE 5 : APPORTS
{{#associes}}
- {{nom}} apporte {{#nature_apport=Numéraire}}en numéraire {{/nature_apport}}{{#nature_apport=Nature}}en nature ({{bien_apporte}}) {{/nature_apport}}la somme ou valeur de {{apport}}.
{{/associes}}

ARTICLE 6 : CAPITAL SOCIAL
Le capital social est fixé à {{capital|lettres}} francs CFA ({{capital}}).

ARTICLE 7 : GÉRANCE
{{#gerant_associe=Non}}
Est nommé gérant pour une durée indéterminée : {{gerant}}.
{{/gerant_associe}}
{{#gerant_associe=Oui}}
Est nommé gérant pour une durée indéterminée l'associé : {{gerant_designe}}.
{{/gerant_associe}}

Fait à {{lieu_signature}}, le {{@date}}.
Référence du dossier : {{@reference}}`,
      },
      {
        title: "Déclaration de souscription et de versement — génération des actes",
        category: "Statuts",
        categoryId: category,
        description: "Déclaration notariée de souscription et de versement des apports en numéraire (usage interne).",
        published: false,
        content: `${disclaimer}DÉCLARATION DE SOUSCRIPTION ET DE VERSEMENT

Société {{denomination|majuscules}}, {{forme}} au capital de {{capital}}, dont le siège est à {{siege}}.

Le gérant soussigné déclare que les parts sociales ont été souscrites et libérées comme suit :
{{#associes}}
{{#nature_apport=Numéraire}}
- {{nom}} : {{apport}} ({{apport|lettres}} francs CFA), versés en numéraire.
{{/nature_apport}}
{{/associes}}

Les fonds ont été déposés auprès de : {{banque_depositaire}}.

Fait le {{@date}}.`,
      },
      {
        title: "PV de nomination du gérant — génération des actes",
        category: "Procès-verbaux",
        categoryId: await categoryId("legal_template", "Procès-verbaux"),
        description: "Procès-verbal de nomination d'un gérant non associé (usage interne).",
        published: false,
        content: `${disclaimer}PROCÈS-VERBAL DES DÉCISIONS DES ASSOCIÉS
Société {{denomination|majuscules}}, {{forme}} au capital de {{capital}}

Les associés :
{{#associes}}
- {{nom}}
{{/associes}}

décident de nommer en qualité de gérant, pour une durée indéterminée :
{{gerant}}, joignable au {{telephone_gerant}}.

Le gérant déclare accepter ces fonctions.

Fait le {{@date}}.`,
      },
    ])
    .returning({ id: legalTemplate.id })

  const common = {
    denomination: "company_name",
    forme: "legal_form",
    capital: "capital_amount",
    siege: "head_office",
    "associes.nom": "associate_name",
  }
  await db.insert(documentTypeTemplate).values([
    {
      documentTypeId,
      templateId: statuts.id,
      label: "Statuts",
      sortOrder: 10,
      mapping: {
        ...common,
        objet: "activity",
        gerant: "manager_name",
        gerant_associe: "manager_is_associate",
        "associes.naissance": "associate_birthdate",
        "associes.nature_apport": "associate_contribution_type",
        "associes.apport": "associate_contribution",
        "associes.bien_apporte": "associate_in_kind_description",
      },
    },
    {
      documentTypeId,
      templateId: souscription.id,
      label: "Déclaration de souscription et de versement",
      sortOrder: 20,
      mapping: { ...common, "associes.nature_apport": "associate_contribution_type", "associes.apport": "associate_contribution" },
    },
    {
      documentTypeId,
      templateId: nomination.id,
      label: "PV de nomination du gérant",
      sortOrder: 30,
      // Utile seulement pour un gérant non associé : l'agent supprime le brouillon sinon.
      mapping: { ...common, gerant: "manager_name", telephone_gerant: "manager_phone" },
    },
  ])
}

/** Une démarche du catalogue de démonstration : contenu, questionnaire sur une étape, formules. */
async function seedCatalogService(service: SeedService) {
  const { offers, fields, category, ...content } = service
  const [row] = await db
    .insert(documentType)
    .values({
      ...content,
      category,
      categoryId: await categoryId("document_type", category),
      // Prix d'appel : formule la moins chère, frais légaux compris (recalculé par adminSaveOffers).
      price: Math.min(...offers.map((o) => o.price + (o.fees ?? []).reduce((sum, f) => sum + f.amount, 0))),
      createdBy: "system",
    })
    .onConflictDoNothing({ target: documentType.slug })
    .returning({ id: documentType.id })
  if (!row) return

  const [step] = await db
    .insert(documentStep)
    .values({ documentTypeId: row.id, title: "Votre demande", sortOrder: 10 })
    .returning({ id: documentStep.id })
  await db.insert(documentField).values(
    fields.map((field, index) => ({
      documentTypeId: row.id,
      stepId: step.id,
      label: field.label,
      fieldKey: field.fieldKey,
      fieldType: field.fieldType,
      options: field.options ?? null,
      required: field.required ?? true,
      helpText: field.helpText ?? null,
      phase: field.fieldType === "file" || field.documents ? "documents" : "questionnaire",
      sortOrder: (index + 1) * 10,
    }))
  )
  for (const [index, offer] of offers.entries()) {
    const { fees, ...values } = offer
    const [inserted] = await db
      .insert(documentOffer)
      .values({ ...values, features: values.features ?? [], highlight: values.highlight ?? false, documentTypeId: row.id, sortOrder: index * 10 })
      .returning({ id: documentOffer.id })
    if (fees?.length) {
      await db.insert(documentFee).values(fees.map((fee, i) => ({ ...fee, offerId: inserted.id, sortOrder: i * 10 })))
    }
  }
}
