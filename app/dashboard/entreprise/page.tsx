import { redirect } from "next/navigation"
import { DashboardShell } from "@/components/dashboard-shell"
import { clientNav } from "@/components/client-nav"
import { CompanyManager } from "@/components/company-manager"
import { getMyCompanies } from "@/lib/queries"
import { getSessionUser } from "@/lib/session"

export default async function MyCompanyPage() {
  const user = await getSessionUser()
  if (!user) redirect("/sign-in?next=/dashboard/entreprise")
  const { companies, obligations } = await getMyCompanies()
  const now = new Date()

  return (
    <DashboardShell user={user} nav={clientNav} title="Mon entreprise">
      <p className="mb-6 text-muted-foreground">
        Votre dossier juridique : identité de l&apos;entreprise et calendrier des obligations fiscales, sociales et juridiques.
      </p>
      <CompanyManager
        companies={companies.map((c) => ({
          id: c.id,
          name: c.name,
          legalForm: c.legalForm,
          status: c.status,
          rccm: c.rccm,
          ifu: c.ifu,
          capital: c.capital,
          address: c.address,
          city: c.city,
        }))}
        obligations={obligations.map((o) => ({
          id: o.id,
          companyId: o.companyId,
          title: o.title,
          description: o.description,
          category: o.category,
          dueDate: o.dueDate.toISOString(),
          status: o.status,
          overdue: o.dueDate < now,
        }))}
      />
    </DashboardShell>
  )
}
