"use client"

import { useMemo, useState } from "react"
import { Plus } from "lucide-react"
import { toast } from "sonner"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import type { ActionResult } from "@/lib/action-result"

export type CategoryOption = { id: number; name: string }

/** Comparaison insensible à la casse, aux accents et aux espaces superflus. */
export function normalizeCategoryName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

const byName = (a: CategoryOption, b: CategoryOption) => a.name.localeCompare(b.name, "fr")

/**
 * Liste déroulante de catégories avec recherche. Si la recherche ne donne aucun résultat,
 * un bouton « Ajouter » (ou Entrée) crée la catégorie via `onCreate` et la sélectionne.
 */
export function CategoryCombobox({
  id,
  categories,
  value,
  onValueChange,
  onCreate,
  placeholder = "Choisir ou ajouter une catégorie…",
  disabled = false,
  invalid = false,
}: {
  id?: string
  categories: CategoryOption[]
  value: number | null
  onValueChange: (id: number | null) => void
  onCreate: (name: string) => Promise<ActionResult<CategoryOption>>
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
}) {
  const [items, setItems] = useState(() => [...categories].sort(byName))
  const selected = items.find((c) => c.id === value) ?? null
  const [query, setQuery] = useState(selected?.name ?? "")
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)

  const trimmed = query.replace(/\s+/g, " ").trim()
  const filtered = useMemo(() => {
    // Le champ affiche la catégorie choisie : à la réouverture, on montre toute la liste.
    if (!trimmed || (selected && trimmed === selected.name)) return items
    const q = normalizeCategoryName(trimmed)
    return items.filter((c) => normalizeCategoryName(c.name).includes(q))
  }, [items, trimmed, selected])
  const canCreate = filtered.length === 0 && trimmed.length > 0 && !creating

  async function create() {
    if (!canCreate) return
    setCreating(true)
    try {
      const result = await onCreate(trimmed)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      const created = result.data
      setItems((prev) => (prev.some((c) => c.id === created.id) ? prev : [...prev, created].sort(byName)))
      onValueChange(created.id)
      setQuery(created.name)
      setOpen(false)
      toast.success(`Catégorie « ${created.name} » ajoutée`)
    } catch {
      toast.error("Impossible d'ajouter la catégorie")
    } finally {
      setCreating(false)
    }
  }

  return (
    <Combobox
      items={filtered}
      filter={null}
      value={selected}
      onValueChange={(item: CategoryOption | null) => {
        onValueChange(item?.id ?? null)
        if (item) setQuery(item.name)
      }}
      inputValue={query}
      onInputValueChange={setQuery}
      open={open}
      onOpenChange={setOpen}
      itemToStringLabel={(item: CategoryOption) => item.name}
      isItemEqualToValue={(a: CategoryOption, b: CategoryOption) => a.id === b.id}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        className="w-full"
        placeholder={placeholder}
        maxLength={100}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onKeyDown={(e) => {
          // Aucun résultat : Entrée ajoute la catégorie (au lieu de soumettre le formulaire).
          if (e.key === "Enter" && filtered.length === 0) {
            e.preventDefault()
            void create()
          }
        }}
      />
      <ComboboxContent>
        <ComboboxEmpty className="p-1">
          {trimmed ? (
            <button
              type="button"
              disabled={!canCreate}
              // Garde le focus dans le champ pour que la liste ne se ferme pas avant le clic.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void create()}
              className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm text-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent disabled:opacity-50"
            >
              <Plus className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {creating ? "Ajout en cours…" : <>Ajouter « {trimmed} »</>}
              </span>
            </button>
          ) : (
            <span className="block py-1 text-center text-muted-foreground">Aucune catégorie pour l&apos;instant</span>
          )}
        </ComboboxEmpty>
        <ComboboxList>
          {(item: CategoryOption) => (
            <ComboboxItem key={item.id} value={item}>
              {item.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
