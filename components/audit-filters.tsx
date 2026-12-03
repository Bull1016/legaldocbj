"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { auditActionLabel } from "@/lib/audit-labels"

const ALL = "__all__"

export function AuditFilters({
  actions,
  currentAction,
  currentSearch,
}: {
  actions: string[]
  currentAction?: string
  currentSearch?: string
}) {
  const router = useRouter()
  const [action, setAction] = useState(currentAction || ALL)
  const [search, setSearch] = useState(currentSearch ?? "")
  const items = [{ value: ALL, label: "Toutes les actions" }, ...actions.map((a) => ({ value: a, label: auditActionLabel(a) }))]

  function apply(e: React.FormEvent) {
    e.preventDefault()
    const query = new URLSearchParams()
    if (action !== ALL) query.set("action", action)
    if (search.trim()) query.set("q", search.trim())
    const qs = query.toString()
    router.push(qs ? `/admin/journal?${qs}` : "/admin/journal")
  }

  return (
    <form onSubmit={apply} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="flex flex-col gap-1.5 sm:w-64">
        <Label htmlFor="audit-action">Action</Label>
        <Select items={items} value={action} onValueChange={(v) => v && setAction(v)}>
          <SelectTrigger id="audit-action" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-1 flex-col gap-1.5">
        <Label htmlFor="audit-search">Recherche</Label>
        <Input
          id="audit-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Auteur, identifiant, IP, détail…"
          maxLength={100}
        />
      </div>
      <Button type="submit" className="gap-1.5">
        <Search className="h-4 w-4" aria-hidden="true" /> Filtrer
      </Button>
    </form>
  )
}
