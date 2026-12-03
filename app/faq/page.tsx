import type { Metadata } from "next"
import { HelpCircle } from "lucide-react"
import { SiteHeader } from "@/components/site-header"
import { FaqList, type FaqEntry } from "@/components/faq-list"

export const metadata: Metadata = {
  title: "Questions fréquentes — LegalDoc BJ",
  description: "Réponses aux questions les plus fréquentes sur les démarches juridiques et administratives au Bénin.",
}

// FAQ guidée : réponses rédigées à l'avance, sans intelligence artificielle.
const ENTRIES: FaqEntry[] = [
  {
    question: "Comment créer mon entreprise au Bénin ?",
    answer:
      "Commencez par choisir la forme juridique adaptée (Établissement, SUARL, SARL…) grâce à notre questionnaire d'orientation, puis lancez la demande d'immatriculation en ligne : nous constituons le dossier pour l'APIEX.",
    keywords: ["créer", "entreprise", "sarl", "suarl", "société", "établissement", "statut", "immatriculation", "rccm"],
    href: "/quiz-forme-juridique",
    cta: "Faire le questionnaire d'orientation",
  },
  {
    question: "Comment obtenir un casier judiciaire ou un certificat sans me déplacer ?",
    answer:
      "Commandez la pièce depuis votre espace : remplissez le formulaire de la démarche, joignez les justificatifs demandés et réglez en ligne. Vous suivez l'avancement et êtes prévenu par e-mail à chaque étape.",
    keywords: ["casier", "judiciaire", "résidence", "certificat", "nationalité", "document", "administratif"],
    href: "/dashboard/nouvelle-demande",
    cta: "Commander une pièce administrative",
  },
  {
    question: "Combien coûte la création d'une entreprise ?",
    answer:
      "Le simulateur estime les frais officiels et les taxes d'immatriculation selon la forme juridique et le capital. Le prix de chaque démarche LegalDoc BJ est affiché avant paiement.",
    keywords: ["tarif", "prix", "coût", "combien", "simulateur", "frais", "taxe"],
    href: "/simulateur",
    cta: "Ouvrir le simulateur",
  },
  {
    question: "Proposez-vous des modèles de statuts ou de contrats ?",
    answer:
      "Oui : la bibliothèque de modèles (statuts OHADA, contrat de prestation…) se remplit en ligne et se télécharge immédiatement.",
    keywords: ["modèle", "contrat", "statuts", "pv", "acte"],
    href: "/modeles-juridiques",
    cta: "Consulter les modèles",
  },
  {
    question: "Puis-je poser une question à un juriste ?",
    answer:
      "Oui. Déposez votre question depuis la page Conseil juridique : un juriste vous répond dans votre espace client et vous êtes prévenu par e-mail.",
    keywords: ["conseil", "juriste", "question", "avocat", "consultation"],
    href: "/conseil-juridique",
    cta: "Poser une question",
  },
  {
    question: "Comment fonctionnent les abonnements entreprise ?",
    answer:
      "Un abonnement couvre 30 jours à partir du paiement. Vous recevez un rappel avant l'échéance et le renouvelez en un clic ; la résiliation prend effet à la fin de la période en cours.",
    keywords: ["abonnement", "pack", "mensuel", "renouvellement", "résiliation", "secrétariat"],
    href: "/abonnements",
    cta: "Voir les offres",
  },
  {
    question: "Mes documents sont-ils protégés ?",
    answer:
      "Les pièces sont stockées dans un espace privé, accessibles seulement par vous et les agents chargés du dossier, et chaque consultation est journalisée. Les durées de conservation sont détaillées dans la politique de confidentialité.",
    keywords: ["sécurité", "données", "confidentialité", "documents", "pièces", "apdp"],
    href: "/confidentialite",
    cta: "Lire la politique de confidentialité",
  },
]

export default function FaqPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="container mx-auto max-w-3xl flex-1 px-4 py-10">
        <div className="mb-8 text-center">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <HelpCircle className="h-4 w-4" aria-hidden="true" /> FAQ guidée
          </span>
          <h1 className="font-serif text-3xl font-bold">Questions fréquentes</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Trouvez rapidement la bonne démarche. Pour un cas particulier, posez votre question à un juriste.
          </p>
        </div>
        <FaqList entries={ENTRIES} />
      </main>
    </div>
  )
}
