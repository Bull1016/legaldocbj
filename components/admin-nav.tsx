"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { NavBadge } from "@/components/nav-badges"

type NavItem = {
  href: string
  label: string
  /** Icône déjà rendue : un composant (fonction) ne peut pas traverser la frontière serveur → client. */
  icon: React.ReactNode
  badge?: number
}

export function AdminNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname()

  return (
    <nav className="flex-1 space-y-1 p-3" aria-label="Navigation admin">
      {items.map((item) => {
        // Mark as active if pathname matches exactly, or starts with href for nested routes
        // /admin must match exactly to avoid matching /admin/demandes etc.
        const active =
          item.href === "/admin"
            ? pathname === "/admin"
            : pathname.startsWith(item.href)

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
            )}
            aria-current={active ? "page" : undefined}
          >
            {item.icon}
            {item.label}
            <NavBadge count={item.badge} label="non lus" />
          </Link>
        )
      })}
    </nav>
  )
}

export function AdminNavMobile({ items }: { items: NavItem[] }) {
  const pathname = usePathname()

  return (
    <>
      {items.map((item) => {
        const active =
          item.href === "/admin"
            ? pathname === "/admin"
            : pathname.startsWith(item.href)

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors",
              active
                ? "bg-accent text-accent-foreground font-semibold"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            )}
            aria-current={active ? "page" : undefined}
          >
            {item.icon}
            {item.label}
            <NavBadge count={item.badge} label="non lus" />
          </Link>
        )
      })}
    </>
  )
}
