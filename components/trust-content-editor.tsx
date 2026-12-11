"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Edit2, Plus, Quote, Save, Trash2, UserRound, X } from "lucide-react"
import { toast } from "sonner"
import {
  adminDeleteTeamMember,
  adminDeleteTestimonial,
  adminSaveTeamMember,
  adminSaveTestimonial,
} from "@/app/actions/catalog"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { teamMemberInputSchema, testimonialInputSchema } from "@/lib/trust-rules"
import { useHydrated } from "@/lib/use-hydrated"

export type TestimonialItem = {
  id: string
  authorName: string
  authorDetail: string | null
  content: string
  documentTypeId: string | null
  consentAt: string
  consentProof: string
  published: boolean
  sortOrder: number
}

export type TeamMemberItem = {
  id: string
  name: string
  title: string
  credentials: string | null
  bio: string | null
  published: boolean
  sortOrder: number
}

const NO_SERVICE = "__aucune__"

/** Back-office « Témoignages & équipe » (lot F3) : contenus réels uniquement. */
export function TrustContentEditor({
  testimonials,
  team,
  services,
}: {
  testimonials: TestimonialItem[]
  team: TeamMemberItem[]
  services: { id: string; name: string }[]
}) {
  return (
    <div className="space-y-10">
      <div>
        <h2 className="font-serif text-3xl font-bold tracking-tight">Témoignages &amp; équipe</h2>
        <p className="text-muted-foreground">
          Preuves de confiance affichées sur l&apos;accueil, les pages démarches et « Qui sommes-nous ». Uniquement des
          contenus réels : un témoignage n&apos;est publié qu&apos;avec le consentement écrit de son auteur.
        </p>
      </div>
      <TestimonialsSection items={testimonials} services={services} />
      <TeamSection items={team} />
    </div>
  )
}

// ---------------------------------------------------------------------------

type TestimonialDraft = Omit<TestimonialItem, "id" | "sortOrder" | "authorDetail"> & {
  id: string | null
  authorDetail: string
  sortOrder: string
}

function emptyTestimonial(): TestimonialDraft {
  return {
    id: null,
    authorName: "",
    authorDetail: "",
    content: "",
    documentTypeId: null,
    consentAt: "",
    consentProof: "",
    published: false,
    sortOrder: "0",
  }
}

function TestimonialsSection({ items, services }: { items: TestimonialItem[]; services: { id: string; name: string }[] }) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [draft, setDraft] = useState<TestimonialDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [toDelete, setToDelete] = useState<TestimonialItem | null>(null)
  const serviceItems = [{ value: NO_SERVICE, label: "Aucune démarche" }, ...services.map((s) => ({ value: s.id, label: s.name }))]
  const serviceName = (id: string | null) => services.find((s) => s.id === id)?.name

  async function save() {
    if (!draft) return
    const payload = { ...draft, sortOrder: Number(draft.sortOrder) || 0 }
    const check = testimonialInputSchema.safeParse(payload)
    if (!check.success) {
      toast.error(check.error.issues[0]?.message ?? "Témoignage invalide")
      return
    }
    setSaving(true)
    try {
      const result = await adminSaveTestimonial(payload)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Témoignage enregistré")
      setDraft(null)
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="temoignages-titre">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="temoignages-titre" className="font-serif text-xl font-semibold">
          Témoignages
        </h3>
        {!draft && (
          <Button type="button" className="gap-1.5" onClick={() => setDraft(emptyTestimonial())}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter un témoignage
          </Button>
        )}
      </div>

      {draft && (
        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between">
            <span className="font-semibold">{draft.id ? "Modifier le témoignage" : "Nouveau témoignage"}</span>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Fermer" onClick={() => setDraft(null)}>
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="t-author">Nom affiché de l&apos;auteur</Label>
              <Input id="t-author" value={draft.authorName} onChange={(e) => setDraft({ ...draft, authorName: e.target.value })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="t-detail">Qualité (facultatif)</Label>
              <Input
                id="t-detail"
                placeholder="Ex : Gérante d'une SARL, Cotonou"
                value={draft.authorDetail}
                onChange={(e) => setDraft({ ...draft, authorDetail: e.target.value })}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="t-content">Témoignage (mot pour mot)</Label>
            <Textarea id="t-content" rows={4} maxLength={1000} value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="t-service">Démarche concernée</Label>
              <Select
                items={serviceItems}
                value={draft.documentTypeId ?? NO_SERVICE}
                onValueChange={(v) => setDraft({ ...draft, documentTypeId: !v || v === NO_SERVICE ? null : String(v) })}
              >
                <SelectTrigger id="t-service" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {serviceItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="t-consent">Date du consentement écrit</Label>
              <Input id="t-consent" type="date" value={draft.consentAt} onChange={(e) => setDraft({ ...draft, consentAt: e.target.value })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="t-order">Ordre d&apos;affichage</Label>
              <Input id="t-order" type="number" min={0} value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="t-proof">Preuve du consentement</Label>
            <Input
              id="t-proof"
              placeholder="Ex : e-mail de l'auteur du 03/12/2026 conservé dans la boîte contact@"
              value={draft.consentProof}
              onChange={(e) => setDraft({ ...draft, consentProof: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-3">
            <Switch id="t-published" checked={draft.published} onCheckedChange={(v) => setDraft({ ...draft, published: v })} />
            <Label htmlFor="t-published">Publié sur le site</Label>
          </div>
          <div className="flex gap-3">
            <Button type="button" className="gap-1.5" disabled={!hydrated || saving} onClick={save}>
              <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>
              Annuler
            </Button>
          </div>
        </Card>
      )}

      {items.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Aucun témoignage. La section « Ils nous font confiance » reste masquée tant qu&apos;aucun n&apos;est publié.
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((item) => (
            <li key={item.id}>
              <Card className="flex h-full flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Quote className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span className="font-semibold">{item.authorName}</span>
                    <Badge variant={item.published ? "default" : "secondary"}>{item.published ? "Publié" : "Masqué"}</Badge>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Modifier le témoignage de ${item.authorName}`}
                      onClick={() => {
                        setDraft({ ...item, authorDetail: item.authorDetail ?? "", sortOrder: String(item.sortOrder) })
                        window.scrollTo({ top: 0, behavior: "smooth" })
                      }}
                    >
                      <Edit2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Supprimer le témoignage de ${item.authorName}`}
                      onClick={() => setToDelete(item)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <p className="line-clamp-3 text-sm text-muted-foreground">{item.content}</p>
                <p className="mt-auto text-xs text-muted-foreground">
                  {serviceName(item.documentTypeId) ? `${serviceName(item.documentTypeId)} · ` : ""}
                  Consentement du {new Date(`${item.consentAt}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })} : {item.consentProof}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Supprimer ce témoignage ?"
        description={<>Le témoignage de {toDelete?.authorName} sera supprimé définitivement (retrait du consentement, par exemple).</>}
        confirmLabel="Supprimer"
        destructive
        onConfirm={async () => {
          if (!toDelete) return
          const result = await adminDeleteTestimonial(toDelete.id)
          if (!result.ok) {
            toast.error(result.error)
            return false
          }
          toast.success("Témoignage supprimé")
          setToDelete(null)
          router.refresh()
        }}
      />
    </section>
  )
}

// ---------------------------------------------------------------------------

type TeamDraft = { id: string | null; name: string; title: string; credentials: string; bio: string; published: boolean; sortOrder: string }

function TeamSection({ items }: { items: TeamMemberItem[] }) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [draft, setDraft] = useState<TeamDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [toDelete, setToDelete] = useState<TeamMemberItem | null>(null)

  async function save() {
    if (!draft) return
    const payload = { ...draft, sortOrder: Number(draft.sortOrder) || 0 }
    const check = teamMemberInputSchema.safeParse(payload)
    if (!check.success) {
      toast.error(check.error.issues[0]?.message ?? "Fiche invalide")
      return
    }
    setSaving(true)
    try {
      const result = await adminSaveTeamMember(payload)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Fiche enregistrée")
      setDraft(null)
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="equipe-titre">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="equipe-titre" className="font-serif text-xl font-semibold">
          Équipe (« Qui sommes-nous »)
        </h3>
        {!draft && (
          <Button
            type="button"
            className="gap-1.5"
            onClick={() => setDraft({ id: null, name: "", title: "", credentials: "", bio: "", published: false, sortOrder: "0" })}
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter un membre
          </Button>
        )}
      </div>

      {draft && (
        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between">
            <span className="font-semibold">{draft.id ? "Modifier la fiche" : "Nouveau membre"}</span>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Fermer" onClick={() => setDraft(null)}>
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="m-name">Nom et prénom</Label>
              <Input id="m-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="m-title">Fonction</Label>
              <Input
                id="m-title"
                placeholder="Ex : Juriste, droit des affaires"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="m-cred">Titres et qualifications vérifiables</Label>
            <Input
              id="m-cred"
              placeholder="Ex : Master en droit des affaires (UAC), 8 ans d'expérience"
              value={draft.credentials}
              onChange={(e) => setDraft({ ...draft, credentials: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="m-bio">Présentation</Label>
            <Textarea id="m-bio" rows={3} maxLength={1500} value={draft.bio} onChange={(e) => setDraft({ ...draft, bio: e.target.value })} />
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-3">
              <Switch id="m-published" checked={draft.published} onCheckedChange={(v) => setDraft({ ...draft, published: v })} />
              <Label htmlFor="m-published">Affiché sur le site</Label>
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor="m-order">Ordre</Label>
              <Input id="m-order" type="number" min={0} className="w-24" value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
            </div>
          </div>
          <div className="flex gap-3">
            <Button type="button" className="gap-1.5" disabled={!hydrated || saving} onClick={save}>
              <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>
              Annuler
            </Button>
          </div>
        </Card>
      )}

      {items.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Aucun membre. « Qui sommes-nous » présente l&apos;équipe dès qu&apos;une fiche est affichée.
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((item) => (
            <li key={item.id}>
              <Card className="flex h-full flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span className="font-semibold">{item.name}</span>
                    <Badge variant={item.published ? "default" : "secondary"}>{item.published ? "Affiché" : "Masqué"}</Badge>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Modifier la fiche de ${item.name}`}
                      onClick={() => {
                        setDraft({
                          ...item,
                          credentials: item.credentials ?? "",
                          bio: item.bio ?? "",
                          sortOrder: String(item.sortOrder),
                        })
                        window.scrollTo({ top: 0, behavior: "smooth" })
                      }}
                    >
                      <Edit2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Supprimer la fiche de ${item.name}`} onClick={() => setToDelete(item)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <p className="text-sm">{item.title}</p>
                {item.credentials && <p className="text-xs text-muted-foreground">{item.credentials}</p>}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Supprimer cette fiche ?"
        description={<>La fiche de {toDelete?.name} sera supprimée définitivement.</>}
        confirmLabel="Supprimer"
        destructive
        onConfirm={async () => {
          if (!toDelete) return
          const result = await adminDeleteTeamMember(toDelete.id)
          if (!result.ok) {
            toast.error(result.error)
            return false
          }
          toast.success("Fiche supprimée")
          setToDelete(null)
          router.refresh()
        }}
      />
    </section>
  )
}
