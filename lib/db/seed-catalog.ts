import type { FieldType } from "@/lib/status"
import type { ServiceFaqItem, ServiceStepContent } from "@/lib/service-content"

/**
 * Catalogue de démonstration (lot F1, décision D7) : une démarche par ligne prioritaire du plan,
 * dans l'ordre Créer → Modifier → Gérer → Fermer → Protéger → Particuliers.
 *
 * ⚠️ Démonstration et tests uniquement. Honoraires, frais légaux, délais, questionnaires et
 * pièces sont INDICATIFS : ils doivent être validés par un juriste (et les frais vérifiés auprès
 * des administrations) avant toute publication en production.
 */

export type SeedField = {
  label: string
  fieldKey: string
  fieldType: FieldType
  options?: string[]
  required?: boolean
  helpText?: string
  /** Pièce justificative demandée après le paiement (D1). Les champs `file` y sont toujours. */
  documents?: boolean
}

export type SeedFee = { label: string; amount: number; payee: string }

export type SeedOffer = {
  key: string
  name: string
  price: number
  description?: string
  features?: string[]
  delayLabel?: string
  highlight?: boolean
  fees?: SeedFee[]
}

export type SeedService = {
  slug: string
  name: string
  category: string
  sortOrder: number
  description: string
  tagline: string
  delayLabel: string
  includes: string[]
  steps?: ServiceStepContent[]
  faq: ServiceFaqItem[]
  seoDescription?: string
  offers: SeedOffer[]
  fields: SeedField[]
}

const identityDocs: SeedField = {
  label: "Pièce d'identité (CNI, passeport ou CIP)",
  fieldKey: "identity_document",
  fieldType: "file",
}

const companyFields: SeedField[] = [
  { label: "Dénomination de la société", fieldKey: "company_name", fieldType: "text" },
  { label: "Numéro RCCM", fieldKey: "rccm_number", fieldType: "text", helpText: "Ex : RB/COT/24 B 12345" },
]

const rccmExtract: SeedField = {
  label: "Extrait RCCM de moins de 3 mois",
  fieldKey: "rccm_extract",
  fieldType: "file",
}

const statutesCopy: SeedField = { label: "Statuts à jour", fieldKey: "current_statutes", fieldType: "file" }

/** Formules standard « Essentiel / Standard / Express » avec les mêmes frais légaux. */
function threeOffers(base: number, fees: SeedFee[], delays: [string, string, string]): SeedOffer[] {
  return [
    {
      key: "essentiel",
      name: "Essentiel",
      price: base,
      description: "Vous avez vos documents : nous vérifions et accomplissons les formalités.",
      features: ["Vérification du dossier par un juriste", "Dépôt et suivi des formalités", "Documents dans votre espace"],
      delayLabel: delays[0],
      fees,
    },
    {
      key: "standard",
      name: "Standard",
      price: Math.round(base * 1.5),
      description: "Actes rédigés par un juriste et formalités incluses.",
      features: ["Actes rédigés sur mesure", "Dépôt et suivi des formalités", "Échanges avec votre juriste"],
      delayLabel: delays[1],
      highlight: true,
      fees,
    },
    {
      key: "express",
      name: "Express",
      price: Math.round(base * 2.2),
      description: "Tout le Standard, traité en priorité.",
      features: ["Tout le contenu de la formule Standard", "Dossier traité en priorité"],
      delayLabel: delays[2],
      fees,
    },
  ]
}

const greffeFee = (amount: number): SeedFee => ({ label: "Frais de greffe et d'inscription au RCCM", amount, payee: "APIEx" })

const commonFaq: ServiceFaqItem[] = [
  {
    question: "Dois-je créer un compte pour commencer ?",
    answer: "Non. Vous répondez au questionnaire sans compte ; le compte et le paiement viennent à la fin, avant le dépôt des pièces.",
  },
  {
    question: "Le prix affiché comprend-il les frais légaux ?",
    answer: "Oui. Le prix comprend nos honoraires et les frais légaux, que nous reversons pour vous ; ils apparaissent séparément sur votre reçu.",
  },
]

export const CATALOG_SEED: SeedService[] = [
  // ------------------------------------------------------------------ Créer
  {
    slug: "creation-sa",
    name: "Création d'une société anonyme (SA)",
    category: "Créer",
    sortOrder: 20,
    description: "Constitution d'une SA : statuts, souscription du capital, organes de direction et immatriculation au RCCM.",
    tagline: "Votre SA constituée et immatriculée, statuts rédigés par un juriste.",
    delayLabel: "15 à 20 jours ouvrés",
    includes: ["Statuts de SA rédigés sur mesure", "Déclaration de souscription et de versement", "Immatriculation RCCM et IFU", "Documents officiels dans votre espace"],
    faq: [
      { question: "Quel capital minimum pour une SA ?", answer: "L'Acte uniforme OHADA fixe le capital minimum d'une SA à 10 000 000 FCFA. Votre juriste vérifie le montant et sa libération." },
      ...commonFaq,
    ],
    offers: threeOffers(150000, [greffeFee(50000)], ["20 jours ouvrés", "15 jours ouvrés", "10 jours ouvrés"]),
    fields: [
      { label: "Dénomination envisagée", fieldKey: "company_name", fieldType: "text" },
      { label: "Montant du capital social", fieldKey: "capital_amount", fieldType: "amount" },
      { label: "Mode d'administration", fieldKey: "governance", fieldType: "radio", options: ["Conseil d'administration", "Administrateur général"] },
      { label: "Activité principale", fieldKey: "activity", fieldType: "textarea" },
      identityDocs,
    ],
  },
  {
    slug: "creation-association",
    name: "Création d'une association",
    category: "Créer",
    sortOrder: 30,
    description: "Rédaction des statuts, procès-verbal de l'assemblée constitutive et déclaration de l'association.",
    tagline: "Votre association déclarée, statuts et procès-verbal prêts.",
    delayLabel: "3 à 4 semaines",
    includes: ["Statuts de l'association", "Procès-verbal de l'assemblée constitutive", "Dépôt de la déclaration", "Suivi jusqu'au récépissé"],
    faq: commonFaq,
    offers: threeOffers(60000, [{ label: "Frais de déclaration", amount: 15000, payee: "Administration" }], ["4 semaines", "3 semaines", "2 semaines"]),
    fields: [
      { label: "Nom de l'association", fieldKey: "association_name", fieldType: "text" },
      { label: "Objet de l'association", fieldKey: "purpose", fieldType: "textarea" },
      { label: "Adresse du siège", fieldKey: "head_office", fieldType: "text" },
      { label: "Nombre de membres fondateurs", fieldKey: "founders_count", fieldType: "number" },
      identityDocs,
    ],
  },
  {
    slug: "creation-ong",
    name: "Création d'une ONG",
    category: "Créer",
    sortOrder: 40,
    description: "Constitution d'une organisation non gouvernementale : statuts, règlement intérieur et dossier de reconnaissance.",
    tagline: "Votre ONG constituée, avec un dossier de reconnaissance complet.",
    delayLabel: "4 à 6 semaines",
    includes: ["Statuts et règlement intérieur", "Procès-verbal de l'assemblée constitutive", "Constitution du dossier de reconnaissance", "Suivi auprès de l'administration"],
    faq: commonFaq,
    offers: threeOffers(90000, [{ label: "Frais de dossier", amount: 25000, payee: "Administration" }], ["6 semaines", "5 semaines", "4 semaines"]),
    fields: [
      { label: "Nom de l'ONG", fieldKey: "ngo_name", fieldType: "text" },
      { label: "Domaines d'intervention", fieldKey: "domains", fieldType: "multiselect", options: ["Santé", "Éducation", "Environnement", "Droits humains", "Développement local", "Autre"] },
      { label: "Adresse du siège", fieldKey: "head_office", fieldType: "text" },
      identityDocs,
    ],
  },

  // --------------------------------------------------------------- Modifier
  {
    slug: "transfert-siege-social",
    name: "Transfert de siège social",
    category: "Modifier",
    sortOrder: 10,
    description: "Décision des associés, mise à jour des statuts et inscription modificative au RCCM.",
    tagline: "Votre nouveau siège enregistré, statuts mis à jour.",
    delayLabel: "7 à 10 jours ouvrés",
    includes: ["Procès-verbal de décision", "Statuts mis à jour", "Inscription modificative au RCCM", "Extrait RCCM à jour"],
    faq: commonFaq,
    offers: threeOffers(50000, [greffeFee(20000)], ["10 jours ouvrés", "7 jours ouvrés", "5 jours ouvrés"]),
    fields: [...companyFields, { label: "Nouvelle adresse du siège", fieldKey: "new_head_office", fieldType: "text" }, { label: "Date d'effet souhaitée", fieldKey: "effective_date", fieldType: "date" }, rccmExtract, statutesCopy],
  },
  {
    slug: "changement-gerant",
    name: "Changement de gérant",
    category: "Modifier",
    sortOrder: 20,
    description: "Nomination d'un nouveau gérant : décision des associés, acceptation et formalités au RCCM.",
    tagline: "Nouveau gérant nommé et déclaré, sans erreur de procédure.",
    delayLabel: "7 à 10 jours ouvrés",
    includes: ["Procès-verbal de nomination", "Déclaration d'acceptation", "Inscription modificative au RCCM"],
    faq: commonFaq,
    offers: threeOffers(50000, [greffeFee(20000)], ["10 jours ouvrés", "7 jours ouvrés", "5 jours ouvrés"]),
    fields: [
      ...companyFields,
      { label: "Nom du gérant sortant", fieldKey: "former_manager", fieldType: "text" },
      { label: "Nom du nouveau gérant", fieldKey: "new_manager", fieldType: "text" },
      { label: "Motif", fieldKey: "reason", fieldType: "select", options: ["Démission", "Révocation", "Fin de mandat", "Décès"] },
      { label: "Pièce d'identité du nouveau gérant", fieldKey: "new_manager_identity", fieldType: "file" },
      rccmExtract,
    ],
  },
  {
    slug: "augmentation-capital",
    name: "Augmentation de capital",
    category: "Modifier",
    sortOrder: 30,
    description: "Augmentation du capital par apport en numéraire, en nature ou incorporation de réserves.",
    tagline: "Votre capital augmenté, actes et formalités compris.",
    delayLabel: "10 à 15 jours ouvrés",
    includes: ["Procès-verbal d'assemblée extraordinaire", "Statuts mis à jour", "Inscription modificative au RCCM"],
    faq: commonFaq,
    offers: threeOffers(80000, [greffeFee(25000)], ["15 jours ouvrés", "10 jours ouvrés", "7 jours ouvrés"]),
    fields: [
      ...companyFields,
      { label: "Capital actuel", fieldKey: "current_capital", fieldType: "amount" },
      { label: "Nouveau capital", fieldKey: "new_capital", fieldType: "amount" },
      { label: "Mode d'augmentation", fieldKey: "method", fieldType: "radio", options: ["Apport en numéraire", "Apport en nature", "Incorporation de réserves"] },
      statutesCopy,
    ],
  },
  {
    slug: "cession-parts-sociales",
    name: "Cession de parts sociales",
    category: "Modifier",
    sortOrder: 40,
    description: "Acte de cession, agrément des associés si nécessaire, mise à jour des statuts et formalités.",
    tagline: "La cession de vos parts sécurisée, de l'acte au RCCM.",
    delayLabel: "10 à 15 jours ouvrés",
    includes: ["Acte de cession de parts", "Procès-verbal d'agrément", "Statuts mis à jour", "Inscription modificative au RCCM"],
    faq: commonFaq,
    offers: threeOffers(70000, [greffeFee(20000)], ["15 jours ouvrés", "10 jours ouvrés", "7 jours ouvrés"]),
    fields: [
      ...companyFields,
      { label: "Cédant", fieldKey: "transferor", fieldType: "text" },
      { label: "Cessionnaire", fieldKey: "transferee", fieldType: "text" },
      { label: "Nombre de parts cédées", fieldKey: "shares_count", fieldType: "number" },
      { label: "Prix de cession", fieldKey: "price", fieldType: "amount" },
      statutesCopy,
    ],
  },
  {
    slug: "modification-objet-social",
    name: "Modification de l'objet social",
    category: "Modifier",
    sortOrder: 50,
    description: "Extension ou changement d'activité : décision des associés, statuts et RCCM.",
    tagline: "Votre nouvelle activité inscrite dans les statuts et au RCCM.",
    delayLabel: "7 à 10 jours ouvrés",
    includes: ["Procès-verbal de décision", "Statuts mis à jour", "Inscription modificative au RCCM"],
    faq: commonFaq,
    offers: threeOffers(50000, [greffeFee(20000)], ["10 jours ouvrés", "7 jours ouvrés", "5 jours ouvrés"]),
    fields: [...companyFields, { label: "Nouvel objet social", fieldKey: "new_purpose", fieldType: "textarea" }, statutesCopy],
  },

  // ------------------------------------------------------------------ Gérer
  {
    slug: "approbation-comptes",
    name: "Approbation des comptes annuels (AGO)",
    category: "Gérer",
    sortOrder: 10,
    description: "Convocation, procès-verbal d'assemblée générale ordinaire et dépôt des états financiers.",
    tagline: "Votre AGO annuelle tenue dans les règles, sans y penser.",
    delayLabel: "5 à 7 jours ouvrés",
    includes: ["Convocations des associés", "Procès-verbal d'AGO", "Dépôt des états financiers"],
    faq: [
      { question: "Quand faut-il approuver les comptes ?", answer: "Dans les six mois suivant la clôture de l'exercice, selon l'Acte uniforme OHADA." },
      ...commonFaq,
    ],
    offers: threeOffers(40000, [{ label: "Frais de dépôt", amount: 10000, payee: "Greffe" }], ["7 jours ouvrés", "5 jours ouvrés", "3 jours ouvrés"]),
    fields: [
      ...companyFields,
      { label: "Exercice clos le", fieldKey: "fiscal_year_end", fieldType: "date" },
      { label: "Résultat de l'exercice", fieldKey: "result", fieldType: "amount" },
      { label: "Affectation du résultat", fieldKey: "allocation", fieldType: "select", options: ["Report à nouveau", "Distribution de dividendes", "Réserves"] },
      { label: "États financiers de l'exercice", fieldKey: "financial_statements", fieldType: "file" },
    ],
  },
  {
    slug: "domiciliation-entreprise",
    name: "Domiciliation d'entreprise",
    category: "Gérer",
    sortOrder: 20,
    description: "Une adresse pour le siège de votre société, avec réception de votre courrier.",
    tagline: "Une adresse professionnelle pour votre siège, sans bail commercial.",
    delayLabel: "48 heures ouvrées",
    includes: ["Contrat de domiciliation", "Attestation de domiciliation", "Réception du courrier"],
    faq: commonFaq,
    offers: [
      { key: "standard", name: "12 mois", price: 30000, highlight: true, features: ["Attestation de domiciliation", "Réception du courrier"], delayLabel: "48 heures ouvrées" },
    ],
    fields: [{ label: "Dénomination de la société (existante ou en création)", fieldKey: "company_name", fieldType: "text" }, { label: "Date de début souhaitée", fieldKey: "start_date", fieldType: "date" }, identityDocs],
  },
  {
    slug: "secretariat-juridique",
    name: "Secrétariat juridique annuel",
    category: "Gérer",
    sortOrder: 30,
    description: "Tenue des registres, assemblées annuelles et rappels de vos échéances juridiques.",
    tagline: "Votre vie juridique tenue à jour toute l'année.",
    delayLabel: "Mise en place sous 10 jours",
    includes: ["Assemblée annuelle d'approbation des comptes", "Tenue des registres", "Rappels des échéances"],
    faq: commonFaq,
    offers: [{ key: "standard", name: "Annuel", price: 150000, highlight: true, features: ["Une AGO par an", "Registres à jour"], delayLabel: "Mise en place sous 10 jours" }],
    fields: [...companyFields, { label: "Date de clôture de l'exercice", fieldKey: "fiscal_year_end", fieldType: "date" }, statutesCopy],
  },

  // ----------------------------------------------------------------- Fermer
  {
    slug: "dissolution-societe",
    name: "Dissolution de société",
    category: "Fermer",
    sortOrder: 10,
    description: "Décision de dissolution anticipée, nomination du liquidateur et formalités.",
    tagline: "La dissolution de votre société décidée et déclarée dans les règles.",
    delayLabel: "10 à 15 jours ouvrés",
    includes: ["Procès-verbal de dissolution", "Nomination du liquidateur", "Inscription modificative au RCCM"],
    faq: commonFaq,
    offers: threeOffers(70000, [greffeFee(20000)], ["15 jours ouvrés", "10 jours ouvrés", "7 jours ouvrés"]),
    fields: [...companyFields, { label: "Nom du liquidateur", fieldKey: "liquidator", fieldType: "text" }, { label: "Motif de la dissolution", fieldKey: "reason", fieldType: "textarea", required: false }, rccmExtract],
  },
  {
    slug: "liquidation-societe",
    name: "Liquidation amiable",
    category: "Fermer",
    sortOrder: 20,
    description: "Comptes de liquidation, procès-verbal de clôture et formalités de fin de liquidation.",
    tagline: "La clôture de la liquidation préparée et déposée pour vous.",
    delayLabel: "10 à 15 jours ouvrés",
    includes: ["Procès-verbal de clôture de liquidation", "Dépôt des comptes de liquidation"],
    faq: commonFaq,
    offers: threeOffers(70000, [greffeFee(20000)], ["15 jours ouvrés", "10 jours ouvrés", "7 jours ouvrés"]),
    fields: [...companyFields, { label: "Date de la dissolution", fieldKey: "dissolution_date", fieldType: "date" }, { label: "Comptes de liquidation", fieldKey: "liquidation_accounts", fieldType: "file" }],
  },
  {
    slug: "radiation-rccm",
    name: "Radiation du RCCM",
    category: "Fermer",
    sortOrder: 30,
    description: "Demande de radiation de la société ou de l'établissement au registre du commerce.",
    tagline: "Votre radiation demandée et suivie jusqu'à l'attestation.",
    delayLabel: "7 à 10 jours ouvrés",
    includes: ["Formulaire de radiation", "Dépôt et suivi", "Attestation de radiation"],
    faq: commonFaq,
    offers: threeOffers(40000, [greffeFee(15000)], ["10 jours ouvrés", "7 jours ouvrés", "5 jours ouvrés"]),
    fields: [...companyFields, { label: "Type de structure", fieldKey: "structure_type", fieldType: "radio", options: ["Société", "Entreprise individuelle (établissement)"] }, rccmExtract],
  },

  // ---------------------------------------------------------------- Protéger
  {
    slug: "depot-marque-oapi",
    name: "Dépôt de marque (OAPI)",
    category: "Protéger",
    sortOrder: 10,
    description: "Recherche d'antériorité, choix des classes et dépôt de votre marque auprès de l'OAPI.",
    tagline: "Votre marque protégée dans les États membres de l'OAPI.",
    delayLabel: "Dépôt sous 10 jours ouvrés",
    includes: ["Conseil sur les classes de produits et services", "Constitution et dépôt du dossier", "Suivi jusqu'à l'enregistrement"],
    faq: [
      { question: "Combien de temps dure la protection ?", answer: "Dix ans à compter du dépôt, renouvelable." },
      ...commonFaq,
    ],
    offers: [
      {
        key: "standard",
        name: "Dépôt (1 classe)",
        price: 100000,
        highlight: true,
        features: ["Conseil sur la classe", "Dépôt et suivi"],
        delayLabel: "Dépôt sous 10 jours ouvrés",
        fees: [{ label: "Taxes de dépôt OAPI (1 classe)", amount: 150000, payee: "OAPI" }],
      },
    ],
    fields: [
      { label: "Nom de la marque", fieldKey: "brand_name", fieldType: "text" },
      { label: "Type de marque", fieldKey: "brand_type", fieldType: "radio", options: ["Verbale", "Figurative (logo)", "Semi-figurative"] },
      { label: "Produits et services visés", fieldKey: "goods_services", fieldType: "textarea" },
      { label: "Logo de la marque", fieldKey: "brand_logo", fieldType: "file", required: false },
    ],
  },

  // ------------------------------------------------------------ Particuliers
  {
    slug: "certificat-nationalite",
    name: "Certificat de nationalité",
    category: "Particuliers",
    sortOrder: 20,
    description: "Demande du certificat de nationalité béninoise auprès du tribunal compétent.",
    tagline: "Votre certificat de nationalité demandé sans vous déplacer.",
    delayLabel: "2 à 3 semaines",
    includes: ["Vérification des pièces", "Dépôt de la demande", "Retrait et envoi du certificat"],
    faq: commonFaq,
    offers: [{ key: "standard", name: "Standard", price: 10000, highlight: true, delayLabel: "2 à 3 semaines" }],
    fields: [
      { label: "Nom et prénoms", fieldKey: "full_name", fieldType: "text" },
      { label: "Date de naissance", fieldKey: "birth_date", fieldType: "date" },
      { label: "Lieu de naissance", fieldKey: "birth_place", fieldType: "text" },
      { label: "Acte de naissance", fieldKey: "birth_certificate", fieldType: "file" },
      identityDocs,
    ],
  },
  {
    slug: "acte-etat-civil",
    name: "Copie d'acte d'état civil",
    category: "Particuliers",
    sortOrder: 30,
    description: "Copie intégrale ou extrait d'acte de naissance, de mariage ou de décès.",
    tagline: "Votre copie d'acte d'état civil, demandée pour vous.",
    delayLabel: "1 à 2 semaines",
    includes: ["Demande auprès de la mairie concernée", "Suivi et envoi de la copie"],
    faq: commonFaq,
    offers: [{ key: "standard", name: "Standard", price: 7500, highlight: true, delayLabel: "1 à 2 semaines" }],
    fields: [
      { label: "Type d'acte", fieldKey: "act_type", fieldType: "select", options: ["Naissance", "Mariage", "Décès"] },
      { label: "Nom et prénoms de la personne concernée", fieldKey: "full_name", fieldType: "text" },
      { label: "Commune de l'acte", fieldKey: "commune", fieldType: "text" },
      { label: "Date de l'événement", fieldKey: "event_date", fieldType: "date" },
      identityDocs,
    ],
  },
]
