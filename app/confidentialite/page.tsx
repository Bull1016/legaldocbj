import type { Metadata } from "next"
import Link from "next/link"
import { SiteHeader } from "@/components/site-header"
import { getIssuerInfo } from "@/lib/company-info"

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description: "Comment LegalDoc BJ collecte, protège et conserve vos données personnelles, et comment exercer vos droits.",
  alternates: { canonical: "/confidentialite" },
}

// Page alignée sur le code (lot H) : durées appliquées par `app/api/cron/data-retention`,
// suppression à la demande par `lib/account-deletion.ts`, export par `/api/account/export`.
// Toute évolution de ces traitements doit être reportée ici.

export default function ConfidentialitePage() {
  const issuer = getIssuerInfo()

  return (
    <div className="flex min-h-screen flex-col bg-muted/50">
      <SiteHeader />
      <main id="contenu" className="container mx-auto max-w-4xl flex-1 px-4 py-12">
        <h1 className="mb-6 text-3xl font-bold text-foreground">Politique de confidentialité</h1>
        <div className="space-y-8 rounded-xl border border-border bg-card p-8 leading-relaxed text-foreground shadow-sm">
          <section>
            <h2 className="mb-2 text-xl font-semibold">1. Responsable du traitement et bases légales</h2>
            <p>
              Le responsable du traitement est <strong>{issuer.legalName}</strong>
              {issuer.rccm ? ` (RCCM ${issuer.rccm})` : ""}
              {issuer.address ? `, ${issuer.address}` : ""}. Les traitements reposent sur l&apos;exécution du contrat
              (instruction de vos démarches, consultations, abonnements), le respect de nos obligations légales
              (comptabilité, conformité) et, pour les e-mails de relance, notre intérêt légitime, auquel vous pouvez vous
              opposer en un clic depuis chaque e-mail.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-xl font-semibold">2. Données collectées</h2>
            <ul className="list-disc space-y-1 pl-6">
              <li>Compte : nom, adresse e-mail, mot de passe (stocké sous forme chiffrée), vérification en deux étapes.</li>
              <li>Démarches : réponses aux questionnaires, pièces justificatives (identité, domicile, entreprise), messages échangés avec nos agents, documents livrés.</li>
              <li>Entreprises : dénomination, forme, RCCM, IFU, adresse, obligations suivies.</li>
              <li>Consultations : vos questions et nos réponses.</li>
              <li>Paiements et reçus : montants, références de transaction, mode de paiement. Nous ne recevons jamais vos numéros de carte ou codes Mobile Money.</li>
              <li>Sécurité : journal des accès aux documents et des actions sensibles (adresse IP comprise).</li>
            </ul>
            <p className="mt-2">
              Seul le cookie de session nécessaire à la connexion est déposé ; aucun cookie publicitaire. La mesure
              d&apos;audience (Vercel Web Analytics) fonctionne sans cookie ni identifiant personnel. Les réponses d&apos;un
              questionnaire commencé sans compte restent dans votre navigateur (stockage local, 30 jours) jusqu&apos;à la
              création de la demande.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-xl font-semibold">3. Qui accède à vos données</h2>
            <p>
              Au sein de LegalDoc BJ, un agent n&apos;accède qu&apos;aux demandes qui lui sont confiées et aux demandes en
              attente d&apos;attribution ; les administrateurs accèdent à l&apos;ensemble pour la supervision. Le personnel
              se connecte obligatoirement avec une vérification en deux étapes, et chaque consultation d&apos;un document est
              journalisée.
            </p>
            <p className="mt-2">Nos sous-traitants :</p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li><strong>Vercel</strong> : hébergement de l&apos;application, stockage privé des fichiers (Vercel Blob) et mesure d&apos;audience anonyme.</li>
              <li><strong>Hébergeur de la base de données</strong> : stockage chiffré de la base PostgreSQL (infrastructure cloud).</li>
              <li><strong>FedaPay</strong> : encaissement des paiements par carte et Mobile Money.</li>
              <li><strong>Resend</strong> : envoi des e-mails de suivi.</li>
              <li><strong>Prestataire de signature électronique</strong> : uniquement lorsque ce service sera proposé ; cette page sera mise à jour avant sa mise en service.</li>
            </ul>
            <p className="mt-2">
              Les frais légaux sont reversés aux organismes concernés (APIEx, greffe, notaire…), qui reçoivent les
              informations nécessaires à la formalité.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-xl font-semibold">4. Transferts hors du Bénin</h2>
            <p>
              Vercel, Resend et l&apos;hébergeur de la base de données traitent les données dans des centres situés hors
              du Bénin (notamment aux États-Unis et dans l&apos;Union européenne). Ces transferts sont encadrés par des
              engagements contractuels de protection des données ; les échanges sont chiffrés (HTTPS) et les fichiers
              sont stockés dans un espace privé, servis uniquement après vérification de vos droits.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-xl font-semibold">5. Durées de conservation</h2>
            <ul className="list-disc space-y-1 pl-6">
              <li><strong>Pièces, documents livrés, messages et actes d&apos;une démarche</strong> : supprimés 5 ans après la clôture (terminée ou rejetée) de la démarche.</li>
              <li><strong>Compte</strong> : anonymisé après 3 ans sans connexion, ou immédiatement sur votre demande (section 6).</li>
              <li><strong>Paiements et reçus</strong> : conservés 10 ans, puis supprimés, conformément à l&apos;article 24 de l&apos;Acte uniforme OHADA relatif au droit comptable, qui impose dix ans de conservation des pièces justificatives comptables.</li>
            </ul>
            <p className="mt-2 text-sm text-muted-foreground">
              Une tâche automatique applique ces durées chaque jour. Lorsqu&apos;une obligation légale, un contentieux ou une
              autorité l&apos;exige, un dossier peut être placé sous gel juridique : il est alors conservé, en accès
              restreint, jusqu&apos;à la levée du gel.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-xl font-semibold">6. Vos droits</h2>
            <p>
              Conformément au Code du numérique du Bénin, vous disposez des droits d&apos;accès, de rectification, de
              portabilité, d&apos;opposition et de suppression. Depuis la page{" "}
              <Link href="/dashboard/donnees" className="text-primary underline">
                « Mes données »
              </Link>{" "}
              de votre espace, vous pouvez :
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                <strong>télécharger vos données</strong> : une archive contenant vos informations au format JSON et vos
                fichiers ;
              </li>
              <li>
                <strong>supprimer votre compte</strong> : après confirmation par mot de passe puis par un lien envoyé par
                e-mail, vos réponses, pièces, documents livrés, messages, questions et entreprises sont effacés et votre
                identité anonymisée. Les reçus de paiement (10 ans) et les dossiers sous gel juridique sont conservés. La
                suppression n&apos;est pas possible tant qu&apos;une démarche est en cours de traitement.
              </li>
            </ul>
            <p className="mt-2">
              Pour toute autre demande, écrivez à notre délégué à la protection des données :{" "}
              <a href="mailto:dpo@legaldoc.bj" className="text-primary underline">
                dpo@legaldoc.bj
              </a>
              . Vous pouvez aussi saisir l&apos;APDP, Rue 6.076 Aïdjèdo à Cotonou, ou par e-mail à{" "}
              <a href="mailto:contact@apdp.bj" className="text-primary underline">
                contact@apdp.bj
              </a>{" "}
              (
              <a href="https://service.apdp.bj/" target="_blank" rel="noreferrer" className="text-primary underline">
                portail de l&apos;APDP
              </a>
              ).
            </p>
          </section>
        </div>
      </main>
    </div>
  )
}
