"use client"

import { createContext, useContext } from "react"

// Compteurs affichés dans la navigation (ex. messages non lus), calculés par le layout
// serveur et lus par DashboardShell : évite de les passer depuis chaque page.
const NavBadgesContext = createContext<Record<string, number>>({})

export function NavBadgesProvider({ badges, children }: { badges: Record<string, number>; children: React.ReactNode }) {
  return <NavBadgesContext.Provider value={badges}>{children}</NavBadgesContext.Provider>
}

export function useNavBadges() {
  return useContext(NavBadgesContext)
}

/** Pastille de compteur ; rien si zéro. */
export function NavBadge({ count, label }: { count?: number; label: string }) {
  if (!count) return null
  return (
    <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-5 text-primary-foreground">
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {label}</span>
    </span>
  )
}
