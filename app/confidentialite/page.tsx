import type { Metadata } from "next"
import { SiteHeader } from "@/components/site-header"

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description: "Comment LegalDoc BJ collecte, protège et conserve vos données personnelles.",
  alternates: { canonical: "/confidentialite" },
}

export default function ConfidentialitePage() {
  return (
    <div className="min-h-screen bg-muted/50 flex flex-col">
      <SiteHeader />
      <main className="flex-1 container mx-auto px-4 py-12 max-w-4xl">
        <h1 className="text-3xl font-bold text-foreground mb-6">Politique de Confidentialité</h1>
        <div className="bg-card p-8 rounded-xl border border-border shadow-sm space-y-6 text-foreground leading-relaxed">
          <section>
            <h2 className="text-xl font-semibold text-foreground mb-2">1. Responsable du Traitement & Bases Légales</h2>
            <p>
              Le responsable du traitement des données personnelles est la société <strong>LegalDoc BJ SARL</strong>. Les traitements de données reposent sur l’exécution du contrat de prestation de service (gestion des démarches juridiques), le respect des obligations légales (lutte contre le blanchiment et conformité fiscale/commerciale) et le consentement explicite des utilisateurs.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mb-2">2. Collecte, Destinataires & Transferts Internationaux</h2>
            <p>
              Nous collectons les données nécessaires à l’instruction de vos démarches : nom, prénom, e-mail, téléphone, pièces d’identité, justificatifs de domicile et informations d’entreprise.
            </p>
            <p className="mt-2">
              Les destinataires et sous-traitants autorisés incluent :
            </p>
            <ul className="list-disc pl-6 mt-2 space-y-1">
              <li><strong>Vercel Blob Storage :</strong> Hébergement et stockage sécurisé des documents joints et fichiers téléversés.</li>
              <li><strong>FedaPay :</strong> Traitement hautement sécurisé des transactions de paiement électronique et mobile money.</li>
              <li><strong>Resend :</strong> Envoi des notifications de suivi par courrier électronique.</li>
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              Les transferts hors du Bénin/UEMOA vers nos prestataires cloud s’effectuent sous garanties appropriées (clauses contractuelles types et chiffrement TLS en transit).
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mb-2">3. Sécurité du Stockage et Durées de Conservation</h2>
            <p>
              Les fichiers téléversés sont stockés dans un espace Vercel Blob privé. Ils sont délivrés uniquement par une route de téléchargement qui vérifie la session et les droits d’accès, puis journalise chaque consultation. L’HTTPS est obligatoire et les réponses ne sont pas mises en cache.
            </p>
            <p className="mt-2">
              Les durées de conservation des données par catégorie s’établissent comme suit :
            </p>
            <ul className="list-disc pl-6 mt-2 space-y-1">
              <li><strong>Pièces justificatives et fichiers de démarches :</strong> supprimés 5 ans après la fin d’une prestation achevée ou rejetée.</li>
              <li><strong>Données de compte utilisateur :</strong> anonymisées après 3 ans sans activité de compte.</li>
              <li><strong>Historique des transactions de paiement :</strong> conservé 10 ans en archive à accès restreint, puis supprimé. Cette durée découle de l’article 24 de l’Acte uniforme OHADA relatif au droit comptable et à l’information financière, qui impose dix ans de conservation des livres et pièces justificatives comptables.</li>
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              Une tâche automatisée applique quotidiennement ces échéances. Lorsqu’une obligation légale, un contentieux ou une demande d’une autorité interdit la suppression, un gel juridique conserve le dossier en archive restreinte jusqu’à sa levée.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-foreground mb-2">4. Vos Droits et Contact APDP</h2>
            <p>
              Conformément au Code du Numérique du Bénin et à la réglementation APDP, vous disposez des droits d’accès, de rectification, de portabilité, d’opposition et de suppression de vos données. Lorsque le traitement repose sur votre consentement, vous pouvez le retirer à tout moment, sans remettre en cause les traitements déjà réalisés licitement. Pour exercer ces droits, contactez notre Délégué à la Protection des Données (DPO) à : <code>dpo@legaldoc.bj</code>.
            </p>
            <p className="mt-2">
              Vous pouvez également déposer une plainte auprès de l’APDP au siège de l’institution, Rue 6.076 Aïdjèdo à Cotonou, ou par e-mail à <a href="mailto:contact@apdp.bj" className="text-primary underline">contact@apdp.bj</a>. Les informations et démarches officielles sont disponibles sur le <a href="https://service.apdp.bj/" target="_blank" rel="noreferrer" className="text-primary underline">portail de l’APDP Bénin</a>.
            </p>
          </section>
        </div>
      </main>
    </div>
  )
}
