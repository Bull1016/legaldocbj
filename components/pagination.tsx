import Link from "next/link"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** Pagination simple par paramètre `?page=` (Server Component). */
export function Pagination({
  page,
  pageSize,
  total,
  basePath,
  params = {},
}: {
  page: number
  pageSize: number
  total: number
  basePath: string
  params?: Record<string, string | undefined>
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  if (pageCount <= 1) return null

  const href = (target: number) => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, value)
    if (target > 1) query.set("page", String(target))
    const qs = query.toString()
    return qs ? `${basePath}?${qs}` : basePath
  }

  return (
    <nav className="flex items-center justify-between gap-3 text-sm" aria-label="Pagination">
      <span className="text-muted-foreground">
        Page {page} sur {pageCount} · {total} élément{total > 1 ? "s" : ""}
      </span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1")}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Précédente
          </Link>
        ) : null}
        {page < pageCount ? (
          <Link href={href(page + 1)} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1")}>
            Suivante <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </nav>
  )
}

export function parsePage(raw: string | undefined) {
  const page = Number(raw)
  return Number.isInteger(page) && page > 0 ? page : 1
}
