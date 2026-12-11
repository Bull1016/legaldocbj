import { redirect } from "next/navigation"
import { getSessionUser } from "@/lib/session"
import { isStaff } from "@/lib/roles"
import { countUnreadMessagesForClient } from "@/lib/messages"
import { NavBadgesProvider } from "@/components/nav-badges"

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  
  if (!user) redirect("/sign-in?next=/dashboard")
  if (isStaff(user.role)) redirect("/admin")

  const unreadMessages = await countUnreadMessagesForClient(user.id)
  return <NavBadgesProvider badges={{ "/dashboard/messages": unreadMessages }}>{children}</NavBadgesProvider>
}
