import { PageSkeleton } from "@/components/page-skeleton"

// Chaque page de l'espace client rend son propre `DashboardShell` : on en reproduit la silhouette.
export default function DashboardLoading() {
  return (
    <div className="flex min-h-dvh bg-background">
      <div className="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar md:block" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-16 border-b border-border bg-card" aria-hidden="true" />
        <main id="contenu" className="flex-1 p-4 md:p-6">
          <PageSkeleton />
        </main>
      </div>
    </div>
  )
}
