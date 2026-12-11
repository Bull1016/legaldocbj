import { SiteHeader } from "@/components/site-header"
import { PageSkeleton } from "@/components/page-skeleton"

export default function ServiceLoading() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="contenu" className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">
        <PageSkeleton rows={3} />
      </main>
    </div>
  )
}
