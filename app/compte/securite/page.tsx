import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { ArrowLeft, ShieldAlert } from "lucide-react"
import { SiteHeader } from "@/components/site-header"
import { TwoFactorSettings } from "@/components/two-factor-settings"
import { Card } from "@/components/ui/card"
import { isStaff } from "@/lib/roles"
import { getSessionUser } from "@/lib/session"

export const metadata: Metadata = { title: "Sécurité du compte — LegalDoc BJ" }
export const dynamic = "force-dynamic"

export default async function AccountSecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ obligatoire?: string }>
}) {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/compte/securite")
  const { obligatoire } = await searchParams
  const staff = isStaff(user.role)

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="container mx-auto max-w-xl flex-1 px-4 py-10">
        <Link
          href={staff ? "/admin" : "/dashboard"}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {staff ? "Back-office" : "Mon espace"}
        </Link>
        <h1 className="mt-4 font-serif text-3xl font-semibold">Sécurité du compte</h1>

        {obligatoire && staff && !user.twoFactorEnabled && (
          <Card className="mt-6 flex gap-3 border-warning/30 bg-warning/10 p-4 text-sm">
            <ShieldAlert className="h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <p>
              Le back-office donne accès à des pièces d&apos;identité et à des données personnelles : la vérification en
              deux étapes est obligatoire pour y accéder.
            </p>
          </Card>
        )}

        <Card className="mt-6 p-6">
          <h2 className="mb-4 font-serif text-xl font-semibold">Vérification en deux étapes</h2>
          <TwoFactorSettings
            enabled={user.twoFactorEnabled}
            canDisable={!staff}
            redirectAfterEnable={staff ? "/admin" : undefined}
          />
        </Card>
      </main>
    </div>
  )
}
