"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowLeft, ArrowUp, ExternalLink, Plus, Save, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { adminSaveServiceContent } from "@/app/actions/catalog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  SERVICE_CONTENT_LIMITS as L,
  serviceContentSchema,
  serviceMetaDescription,
  serviceMetaTitle,
  type ServiceFaqItem,
  type ServiceStepContent,
} from "@/lib/service-content"
import { useHydrated } from "@/lib/use-hydrated"

type Initial = {
  id: string
  name: string
  slug: string
  description: string | null
  tagline: string | null
  delayLabel: string | null
  includes: string[]
  steps: ServiceStepContent[]
  faq: ServiceFaqItem[]
  seoTitle: string | null
  seoDescription: string | null
  sortOrder: number
}

function move<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta
  if (target < 0 || target >= list.length) return list
  const next = [...list]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

/** Contenu de la page publique d'une démarche (lot F2). */
export function ServiceContentEditor({ initial }: { initial: Initial }) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [saving, setSaving] = useState(false)
  const [tagline, setTagline] = useState(initial.tagline ?? "")
  const [delayLabel, setDelayLabel] = useState(initial.delayLabel ?? "")
  // Une ligne par élément inclus.
  const [includes, setIncludes] = useState(initial.includes.join("\n"))
  const [steps, setSteps] = useState<ServiceStepContent[]>(initial.steps)
  const [faq, setFaq] = useState<ServiceFaqItem[]>(initial.faq)
  const [seoTitle, setSeoTitle] = useState(initial.seoTitle ?? "")
  const [seoDescription, setSeoDescription] = useState(initial.seoDescription ?? "")
  const [sortOrder, setSortOrder] = useState(String(initial.sortOrder))

  const payload = {
    tagline,
    delayLabel,
    includes: includes.split("\n"),
    steps,
    faq,
    seoTitle,
    seoDescription,
    sortOrder: Number(sortOrder),
  }
  const check = serviceContentSchema.safeParse(payload)

  const preview = {
    name: initial.name,
    description: initial.description,
    tagline,
    seoTitle,
    seoDescription,
  }

  async function handleSave() {
    if (!check.success) {
      toast.error(check.error.issues[0]?.message ?? "Contenu invalide")
      return
    }
    setSaving(true)
    try {
      const result = await adminSaveServiceContent(initial.id, payload)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Page de la démarche enregistrée")
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/admin/demarches"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour aux démarches
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-3xl font-bold tracking-tight">Page de la démarche</h2>
            <p className="text-muted-foreground">
              Démarche : <span className="font-semibold text-foreground">{initial.name}</span>. Contenu affiché sur{" "}
              <Link href={`/services/${initial.slug}`} target="_blank" className="inline-flex items-center gap-1 font-medium text-primary underline">
                /services/{initial.slug} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              . Formules, pièces et questionnaire viennent de leurs écrans respectifs.
            </p>
          </div>
          <Button type="button" onClick={handleSave} disabled={!hydrated || saving} className="gap-1.5">
            <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
        {!check.success && (
          <p className="text-sm text-warning" role="status">
            À corriger avant d&apos;enregistrer : {check.error.issues[0]?.message}
          </p>
        )}
      </div>

      <Card className="space-y-4 p-5">
        <h3 className="font-serif text-xl font-semibold">Présentation</h3>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sc-tagline">Promesse (une phrase sous le titre)</Label>
          <Input
            id="sc-tagline"
            value={tagline}
            maxLength={L.tagline}
            placeholder="Ex : Votre SARL immatriculée en 7 jours ouvrés, statuts rédigés par un juriste."
            onChange={(e) => setTagline(e.target.value)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sc-delay">Délai indicatif</Label>
            <Input
              id="sc-delay"
              value={delayLabel}
              maxLength={L.delayLabel}
              placeholder="Ex : 7 à 10 jours ouvrés"
              onChange={(e) => setDelayLabel(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Délai global ; chaque formule peut préciser le sien.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sc-order">Ordre dans sa catégorie</Label>
            <Input id="sc-order" type="number" min={0} step={1} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
            <p className="text-xs text-muted-foreground">Croissant ; à égalité, ordre alphabétique.</p>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sc-includes">Ce qui est inclus (un élément par ligne)</Label>
          <Textarea
            id="sc-includes"
            rows={5}
            value={includes}
            onChange={(e) => setIncludes(e.target.value)}
            placeholder={"Vérification du dossier par un juriste\nDépôt auprès de l'administration\nDocuments officiels dans votre espace"}
          />
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-xl font-semibold">Déroulé en étapes</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={steps.length >= L.steps}
            onClick={() => setSteps([...steps, { title: "", text: "" }])}
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter une étape
          </Button>
        </div>
        {steps.length === 0 && <p className="text-sm text-muted-foreground">Aucune étape : la page affiche le déroulé général.</p>}
        <ol className="space-y-3">
          {steps.map((step, index) => (
            <li key={index} className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Étape {index + 1}</span>
                <ItemControls
                  label={`l'étape ${index + 1}`}
                  onUp={() => setSteps(move(steps, index, -1))}
                  onDown={() => setSteps(move(steps, index, 1))}
                  onRemove={() => setSteps(steps.filter((_, i) => i !== index))}
                />
              </div>
              <Input
                aria-label={`Titre de l'étape ${index + 1}`}
                value={step.title}
                maxLength={L.stepTitle}
                placeholder="Ex : Vous répondez au questionnaire"
                onChange={(e) => setSteps(steps.map((s, i) => (i === index ? { ...s, title: e.target.value } : s)))}
              />
              <Textarea
                aria-label={`Description de l'étape ${index + 1}`}
                rows={2}
                value={step.text}
                maxLength={L.stepText}
                onChange={(e) => setSteps(steps.map((s, i) => (i === index ? { ...s, text: e.target.value } : s)))}
              />
            </li>
          ))}
        </ol>
      </Card>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-xl font-semibold">Questions fréquentes</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={faq.length >= L.faq}
            onClick={() => setFaq([...faq, { question: "", answer: "" }])}
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter une question
          </Button>
        </div>
        {faq.length === 0 && <p className="text-sm text-muted-foreground">Aucune question.</p>}
        <ol className="space-y-3">
          {faq.map((item, index) => (
            <li key={index} className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Question {index + 1}</span>
                <ItemControls
                  label={`la question ${index + 1}`}
                  onUp={() => setFaq(move(faq, index, -1))}
                  onDown={() => setFaq(move(faq, index, 1))}
                  onRemove={() => setFaq(faq.filter((_, i) => i !== index))}
                />
              </div>
              <Input
                aria-label={`Question ${index + 1}`}
                value={item.question}
                maxLength={L.question}
                onChange={(e) => setFaq(faq.map((f, i) => (i === index ? { ...f, question: e.target.value } : f)))}
              />
              <Textarea
                aria-label={`Réponse à la question ${index + 1}`}
                rows={3}
                value={item.answer}
                maxLength={L.answer}
                onChange={(e) => setFaq(faq.map((f, i) => (i === index ? { ...f, answer: e.target.value } : f)))}
              />
            </li>
          ))}
        </ol>
      </Card>

      <Card className="space-y-4 p-5">
        <h3 className="font-serif text-xl font-semibold">Référencement</h3>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sc-seo-title">Titre pour les moteurs de recherche ({seoTitle.length}/{L.seoTitle})</Label>
          <Input id="sc-seo-title" value={seoTitle} maxLength={L.seoTitle} placeholder={initial.name} onChange={(e) => setSeoTitle(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sc-seo-desc">Description pour les moteurs de recherche ({seoDescription.length}/{L.seoDescription})</Label>
          <Textarea
            id="sc-seo-desc"
            rows={2}
            value={seoDescription}
            maxLength={L.seoDescription}
            onChange={(e) => setSeoDescription(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Vide : la promesse, sinon la description de la démarche.</p>
        </div>
        <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm" aria-label="Aperçu dans un moteur de recherche">
          <p className="font-medium text-primary">{serviceMetaTitle(preview)} — LegalDoc BJ</p>
          <p className="text-muted-foreground">{serviceMetaDescription(preview) ?? "Aucune description."}</p>
        </div>
      </Card>
    </div>
  )
}

function ItemControls({ label, onUp, onDown, onRemove }: { label: string; onUp: () => void; onDown: () => void; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Monter ${label}`} onClick={onUp}>
        <ArrowUp className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Descendre ${label}`} onClick={onDown}>
        <ArrowDown className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Supprimer ${label}`} onClick={onRemove}>
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  )
}
