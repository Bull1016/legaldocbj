import type { Metadata } from "next"
import Link from "next/link"
import { ShieldCheck, Scale, Eye, UserRound } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { SiteHeader } from "@/components/site-header"
import { SiteFooter } from "@/components/site-footer"
import { WhatsAppButton } from "@/components/whatsapp-button"
import { getPublishedTeam } from "@/lib/trust"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Qui sommes-nous",
  description:
    "LegalDoc BJ : une équipe de juristes au Bénin qui rend les démarches des entreprises et des particuliers simples, claires et suivies en ligne.",
  alternates: { canonical: "/a-propos" },
}

/** « Qui sommes-nous » (lot F3) : équipe réelle, saisie dans le back-office. */
export default async function AboutPage() {
  const team = await getPublishedTeam()

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="contenu" className="mx-auto w-full max-w-4xl flex-1 px-4 py-12">
        <h1 className="font-serif text-4xl font-semibold text-balance">Qui sommes-nous</h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted-foreground">
          LegalDoc BJ accompagne les entrepreneurs et les particuliers dans leurs démarches juridiques et administratives
          au Bénin. Vous répondez à un questionnaire clair, vous payez un prix connu d&apos;avance, et un juriste prend en
          charge votre dossier jusqu&apos;aux documents finaux.
        </p>

        <section className="mt-10 grid gap-4 sm:grid-cols-3" aria-label="Nos engagements">
          {[
            {
              icon: <Scale className="h-5 w-5" aria-hidden="true" />,
              title: "Des juristes",
              text: "Chaque dossier est relu par un juriste avant toute formalité ; aucun acte n'est livré sans relecture.",
            },
            {
              icon: <Eye className="h-5 w-5" aria-hidden="true" />,
              title: "Des prix clairs",
              text: "Honoraires et frais légaux sont affichés séparément avant de commencer, et figurent sur votre reçu.",
            },
            {
              icon: <ShieldCheck className="h-5 w-5" aria-hidden="true" />,
              title: "Vos données protégées",
              text: "Pièces stockées de façon privée, accès journalisés, durées de conservation limitées.",
            },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border border-border bg-card p-5">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary">{item.icon}</span>
              <h2 className="mt-3 font-semibold">{item.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{item.text}</p>
            </div>
          ))}
        </section>

        <section className="mt-12" aria-labelledby="equipe">
          <h2 id="equipe" className="font-serif text-2xl font-semibold">
            L&apos;équipe
          </h2>
          {team.length === 0 ? (
            <p className="mt-3 text-muted-foreground">La présentation de notre équipe sera publiée très prochainement.</p>
          ) : (
            <ul className="mt-5 grid gap-5 sm:grid-cols-2">
              {team.map((member) => (
                <li key={member.id} className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-accent text-accent-foreground">
                      <UserRound className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="font-semibold">{member.name}</h3>
                      <p className="text-sm text-muted-foreground">{member.title}</p>
                    </div>
                  </div>
                  {member.credentials && <p className="mt-3 text-sm font-medium">{member.credentials}</p>}
                  {member.bio && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{member.bio}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="mt-12 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-6">
          <p className="flex-1 font-medium">Un projet, une question ?</p>
          <Link href="/services" className={buttonVariants()}>
            Voir les démarches
          </Link>
          <WhatsAppButton label="Écrire sur WhatsApp" />
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
