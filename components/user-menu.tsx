"use client"

import { LogOut, ShieldCheck, User as UserIcon } from "lucide-react"
import { toast } from "sonner"
import { authClient } from "@/lib/auth-client"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { SessionUser } from "@/lib/session"
import { isStaff } from "@/lib/roles"
import Link from "next/link"
import { useRouter } from "next/navigation"

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

export function UserMenu({ user }: { user: SessionUser }) {
  const router = useRouter()

  async function handleSignOut() {
    try {
      await authClient.signOut()
    } catch {
      toast.error("La déconnexion a échoué. Fermez le navigateur si vous êtes sur un appareil partagé.")
    } finally {
      // Retour à l'accueil, puis nouveau rendu serveur sans la session.
      router.push("/")
      router.refresh()
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Menu du compte"
        className="flex items-center gap-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Avatar className="h-9 w-9">
          <AvatarFallback className="bg-primary text-primary-foreground text-sm">
            {initials(user.name)}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {/* GroupLabel Base UI : doit être dans un Menu.Group, sinon exception à l'ouverture. */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col">
            <span className="truncate font-medium text-foreground">{user.name}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href={isStaff(user.role) ? "/admin" : "/dashboard"} />}>
          <UserIcon className="mr-2 h-4 w-4" aria-hidden="true" />
          {isStaff(user.role) ? "Back-office" : "Mon espace"}
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/compte/securite" />}>
          <ShieldCheck className="mr-2 h-4 w-4" aria-hidden="true" />
          Sécurité du compte
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleSignOut} className="text-destructive focus:text-destructive cursor-pointer">
          <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
          Se déconnecter
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
