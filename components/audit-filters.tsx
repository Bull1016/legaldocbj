"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { auditActionLabel } from "@/lib/audit-labels"

const ALL = "__all__"
const SEARCH_DELAY_MS = 300

/** Filtres du journal d'audit : appliqués automatiquement (action immédiate, recherche après une pause de saisie). */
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
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const items = [{ value: ALL, label: "Toutes les actions" }, ...actions.map((a) => ({ value: a, label: auditActionLabel(a) }))]

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  // Retour à la page 1 à chaque changement de filtre (le paramètre `page` n'est pas repris).
  function apply(nextAction: string, nextSearch: string) {
    if (timer.current) clearTimeout(timer.current)
    const query = new URLSearchParams()
    if (nextAction !== ALL) query.set("action", nextAction)
    if (nextSearch.trim()) query.set("q", nextSearch.trim())
    const qs = query.toString()
    router.replace(qs ? `/admin/journal?${qs}` : "/admin/journal", { scroll: false })
  }

  function onSearchChange(value: string) {
    setSearch(value)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => apply(action, value), SEARCH_DELAY_MS)
  }

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        apply(action, search)
      }}
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
    >
      <div className="flex flex-col gap-1.5 sm:w-64">
        <Label htmlFor="audit-action">Action</Label>
        <Select
          items={items}
          value={action}
          onValueChange={(v) => {
            if (!v) return
            setAction(v)
            apply(v, search)
          }}
        >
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
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Auteur, identifiant, IP, détail…"
          maxLength={100}
        />
      </div>
    </form>
  )
}
