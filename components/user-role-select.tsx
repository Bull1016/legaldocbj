"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { adminUpdateUserRole } from "@/app/actions/admin"
import { ROLE_LABELS } from "@/lib/roles"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const ROLE_ITEMS = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))

export function UserRoleSelect({
  userId,
  currentRole,
  currentUserId,
}: {
  userId: string
  currentRole: string
  currentUserId: string
}) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [role, setRole] = useState(currentRole)

  const isSelf = userId === currentUserId

  async function handleRoleChange(newRole: string) {
    setLoading(true)
    try {
      const result = await adminUpdateUserRole(userId, newRole)
      if (!result.ok) throw new Error(result.error)
      setRole(newRole)
      toast.success("Rôle utilisateur mis à jour")
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur de mise à jour")
      setRole(currentRole) // reset
    } finally {
      setLoading(false)
    }
  }

  if (isSelf) {
    return (
      <span className="text-xs font-semibold px-2 py-1 bg-muted text-muted-foreground rounded border">
        {ROLE_LABELS[role as keyof typeof ROLE_LABELS] ?? role} (Vous)
      </span>
    )
  }

  return (
    <Select
      items={ROLE_ITEMS}
      value={role}
      disabled={loading}
      onValueChange={(v) => v && v !== role && handleRoleChange(v)}
    >
      <SelectTrigger size="sm" className="w-40 text-xs" aria-label="Rôle de l'utilisateur">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ROLE_ITEMS.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
