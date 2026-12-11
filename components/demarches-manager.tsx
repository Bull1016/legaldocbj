"use client"

import { useHydrated } from "@/lib/use-hydrated"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Plus, Edit2, Sliders, Save, X, FileText, AlertCircle, Tags, FileSignature, LayoutTemplate } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table"
import { adminCreateDocumentType, adminSetDocumentTypeActive, adminUpdateDocumentType } from "@/app/actions/admin"
import { createCategoryAction } from "@/app/actions/categories"
import { CategoryCombobox, type CategoryOption } from "@/components/category-combobox"
import { RowActionsMenu } from "@/components/row-actions-menu"
import { StatusSwitch } from "@/components/status-switch"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { formatPrice } from "@/lib/status"
import Link from "next/link"

type DocTypeItem = {
  /** UUID public. */
  id: string
  name: string
  slug: string
  description: string | null
  category: string | null
  categoryId: number | null
  price: number
  active: boolean
  fieldCount: number
}

// La liste vient des props (pas d'état local) : router.refresh() après une écriture
// renvoie la liste à jour depuis le serveur.
export function DemarchesManager({
  demarches,
  categories,
}: {
  demarches: DocTypeItem[]
  categories: CategoryOption[]
}) {
  const router = useRouter()

  // Form States
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const hydrated = useHydrated()

  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [description, setDescription] = useState("")
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [priceXOF, setPriceXOF] = useState("0")
  const [active, setActive] = useState(true)

  function openCreate() {
    setEditingId(null)
    setName("")
    setSlug("")
    setDescription("")
    setCategoryId(null)
    setPriceXOF("0")
    setActive(true)
    setFormOpen(true)
  }

  function openEdit(item: DocTypeItem) {
    setEditingId(item.id)
    setName(item.name)
    setSlug(item.slug)
    setDescription(item.description ?? "")
    setCategoryId(item.categoryId)
    setPriceXOF(item.price.toString())
    setActive(item.active)
    setFormOpen(true)
    // Le formulaire s'ouvre en haut de page : on y ramène l'utilisateur.
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  function closeForm() {
    setFormOpen(false)
    setEditingId(null)
  }

  // Auto-generate slug from name
  function handleNameChange(val: string) {
    setName(val)
    if (!editingId) {
      const generated = val
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") // remove accents
        .replace(/[^a-z0-9]+/g, "-") // replace spaces/chars with hyphen
        .replace(/(^-|-$)+/g, "") // trim hyphen from ends
      setSlug(generated)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    if (!name.trim()) {
      toast.error("Le nom est obligatoire.")
      return
    }
    if (!slug.trim() || !/^[a-z0-9-]+$/.test(slug)) {
      toast.error("Le slug est incorrect (uniquement lettres minuscules, chiffres et tirets).")
      return
    }

    const priceValue = Math.round(parseFloat(priceXOF))
    if (!editingId && (isNaN(priceValue) || priceValue < 0)) {
      toast.error("Le prix doit être un nombre positif.")
      return
    }

    setLoading(true)
    try {
      if (editingId) {
        const result = await adminUpdateDocumentType(editingId, {
          name,
          slug,
          description,
          categoryId,
          active,
        })
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        toast.success("Démarche mise à jour !")
      } else {
        const result = await adminCreateDocumentType({
          name,
          slug,
          description,
          categoryId,
          price: priceValue,
          active,
        })
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        toast.success("Démarche créée avec succès !")
      }
      closeForm()
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Une erreur est survenue.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-serif text-3xl font-bold tracking-tight">Gestion des démarches</h2>
          <p className="text-muted-foreground">
            Configurez les démarches administratives proposées sur LegalDoc BJ et leurs formulaires.
          </p>
        </div>
        {!formOpen && (
          <Button onClick={openCreate} className="gap-1.5 h-10">
            <Plus className="h-4 w-4" /> Nouvelle démarche
          </Button>
        )}
      </div>

      {/* Formulaire de création / édition */}
      {formOpen && (
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4 border-b pb-3">
            <h3 className="font-serif text-xl font-bold text-foreground">
              {editingId ? "Modifier la démarche" : "Créer une nouvelle démarche"}
            </h3>
            <Button variant="ghost" size="sm" onClick={closeForm}>
              <X className="h-4 w-4" />
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="demarche-name">Nom de la démarche</Label>
                <Input
                  id="demarche-name"
                  placeholder="Ex: Casier Judiciaire"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="demarche-slug">Slug d&apos;URL (Unique, généré automatiquement)</Label>
                <Input
                  id="demarche-slug"
                  placeholder="Ex: casier-judiciaire"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="demarche-category">Catégorie</Label>
                <CategoryCombobox
                  // Remonté à chaque ouverture : la saisie repart de la catégorie de la démarche éditée.
                  key={editingId ?? "nouvelle"}
                  id="demarche-category"
                  categories={categories}
                  value={categoryId}
                  onValueChange={setCategoryId}
                  onCreate={(name) => createCategoryAction({ domain: "document_type", name })}
                  placeholder="Ex : Personnel, Entreprise"
                />
              </div>

              {editingId ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">Tarifs</span>
                  <p className="text-sm text-muted-foreground">
                    Les honoraires, frais légaux et options se règlent dans{" "}
                    <Link href={`/admin/demarches/${editingId}/formules`} className="font-medium text-primary underline">
                      Formules et tarifs
                    </Link>
                    .
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="demarche-price">Honoraires de la formule Standard (en FCFA)</Label>
                  <Input
                    id="demarche-price"
                    type="number"
                    step="1"
                    min="0"
                    placeholder="Ex: 50000"
                    value={priceXOF}
                    onChange={(e) => setPriceXOF(e.target.value)}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Autres formules, frais légaux et options : dans « Formules et tarifs », après la création.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="demarche-desc">Description longue</Label>
              <Textarea
                id="demarche-desc"
                placeholder="Décrivez les critères de cette démarche…"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-3 py-2">
              <Switch
                id="demarche-active"
                checked={active}
                onCheckedChange={setActive}
              />
              <Label htmlFor="demarche-active" className="cursor-pointer font-medium text-sm">
                Démarche visible par le public (Active)
              </Label>
            </div>

            <div className="flex gap-3 pt-2">
              <Button type="submit" disabled={!hydrated || loading} className="gap-1.5">
                <Save className="h-4 w-4" /> {loading ? "Enregistrement…" : "Sauvegarder"}
              </Button>
              <Button type="button" variant="outline" onClick={closeForm}>
                Annuler
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Tableau des démarches */}
      <Card className="overflow-hidden">
        {demarches.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
            <FileText className="h-12 w-12 mb-3 text-muted-foreground/40" />
            <p className="text-base font-semibold">Aucune démarche enregistrée</p>
            <p className="text-sm mt-1">Créez votre première démarche pour démarrer.</p>
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="pl-6 font-semibold text-muted-foreground">Nom de la démarche</TableHead>
                <TableHead className="font-semibold text-muted-foreground">Catégorie</TableHead>
                <TableHead className="font-semibold text-muted-foreground">À partir de</TableHead>
                <TableHead className="font-semibold text-muted-foreground">Champs requis</TableHead>
                <TableHead className="font-semibold text-muted-foreground">Statut</TableHead>
                <TableHead className="pr-6 text-right font-semibold text-muted-foreground">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {demarches.map((item) => (
                <TableRow key={item.id} className="hover:bg-muted/30">
                  <TableCell className="pl-6">
                    <div className="flex flex-col">
                      <span className="font-semibold text-foreground">{item.name}</span>
                      <span className="text-[10px] font-mono text-muted-foreground mt-0.5">/{item.slug}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-1 rounded">
                      {item.category ?? "Général"}
                    </span>
                  </TableCell>
                  <TableCell className="font-medium text-foreground">
                    <span className="tabular-nums">{formatPrice(item.price)}</span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {item.fieldCount === 0 ? (
                      <span className="text-warning font-medium inline-flex items-center gap-1">
                        <AlertCircle className="h-3.5 w-3.5" /> Aucun champ
                      </span>
                    ) : (
                      <span className="text-foreground font-medium">
                        {item.fieldCount} {item.fieldCount > 1 ? "champs configurés" : "champ configuré"}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusSwitch
                      checked={item.active}
                      label={`Démarche « ${item.name} » active`}
                      onLabel="Active"
                      offLabel="Inactive"
                      confirmTitle={(next) => (next ? "Activer cette démarche ?" : "Désactiver cette démarche ?")}
                      confirmDescription={(next) =>
                        next ? (
                          <>« {item.name} » sera de nouveau proposée dans le catalogue et pourra recevoir des demandes.</>
                        ) : (
                          <>
                            « {item.name} » disparaîtra du catalogue et ne pourra plus recevoir de nouvelles demandes.
                            Les demandes déjà créées ne sont pas modifiées.
                          </>
                        )
                      }
                      confirmLabel={(next) => (next ? "Activer" : "Désactiver")}
                      successMessage={(next) => (next ? "Démarche activée" : "Démarche désactivée")}
                      onConfirm={(next) => adminSetDocumentTypeActive(item.id, next)}
                    />
                  </TableCell>
                  <TableCell className="pr-6 text-right">
                    <RowActionsMenu label={`Actions pour « ${item.name} »`}>
                      <DropdownMenuItem onClick={() => openEdit(item)}>
                        <Edit2 className="mr-2 h-4 w-4" aria-hidden="true" /> Modifier
                      </DropdownMenuItem>
                      <DropdownMenuItem render={<Link href={`/admin/demarches/${item.id}/contenu`} />}>
                        <LayoutTemplate className="mr-2 h-4 w-4" aria-hidden="true" /> Page de la démarche
                      </DropdownMenuItem>
                      <DropdownMenuItem render={<Link href={`/admin/demarches/${item.id}/champs`} />}>
                        <Sliders className="mr-2 h-4 w-4" aria-hidden="true" /> Configurer les champs
                      </DropdownMenuItem>
                      <DropdownMenuItem render={<Link href={`/admin/demarches/${item.id}/formules`} />}>
                        <Tags className="mr-2 h-4 w-4" aria-hidden="true" /> Formules et tarifs
                      </DropdownMenuItem>
                      <DropdownMenuItem render={<Link href={`/admin/demarches/${item.id}/actes`} />}>
                        <FileSignature className="mr-2 h-4 w-4" aria-hidden="true" /> Modèles d&apos;actes
                      </DropdownMenuItem>
                    </RowActionsMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  )
}
