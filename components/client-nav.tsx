import { Building2, CreditCard, FilePlus2, LayoutDashboard, MessageSquare, MessagesSquare, UserCog } from "lucide-react"
import type { NavItem } from "@/components/dashboard-shell"

const iconClass = "h-4 w-4 shrink-0"

// Éléments déjà rendus : sérialisables vers le composant client DashboardShell.
export const clientNav: NavItem[] = [
  { href: "/dashboard", label: "Tableau de bord", icon: <LayoutDashboard className={iconClass} aria-hidden="true" /> },
  { href: "/dashboard/nouvelle-demande", label: "Nouvelle demande", icon: <FilePlus2 className={iconClass} aria-hidden="true" /> },
  { href: "/dashboard/messages", label: "Messages", icon: <MessageSquare className={iconClass} aria-hidden="true" /> },
  { href: "/dashboard/conseils", label: "Conseils juridiques", icon: <MessagesSquare className={iconClass} aria-hidden="true" /> },
  { href: "/dashboard/entreprise", label: "Mon entreprise", icon: <Building2 className={iconClass} aria-hidden="true" /> },
  { href: "/dashboard/abonnement", label: "Mon abonnement", icon: <CreditCard className={iconClass} aria-hidden="true" /> },
  { href: "/dashboard/donnees", label: "Mes données", icon: <UserCog className={iconClass} aria-hidden="true" /> },
]
