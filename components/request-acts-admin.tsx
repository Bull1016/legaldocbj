"use client"

import { useState } from "react"
import { useConfirm } from "@/components/confirm-dialog"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { AlertTriangle, Download, FileSignature, Loader2, RefreshCw, Send, Trash2, Wand2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  discardRequestActAction,
  generateRequestActsAction,
  publishRequestActAction,
  updateRequestActAction,
} from "@/app/actions/acts"
import { remainingMissing } from "@/lib/act-template"
import type { RequestActMissing } from "@/lib/db/schema"
import { useHydrated } from "@/lib/use-hydrated"
import { formatDateTime } from "@/lib/format"

export type AdminAct = {
  id: string
  linkId: string | null
  label: string
  format: "docx" | "pdf"
  content: string
  missing: RequestActMissing[]
  status: string
  updatedAt: Date
  publishedAt: Date | null
  updatedByName: string | null
}

const FORMAT_ITEMS = [
  { value: "docx", label: "Word (.docx)" },
  { value: "pdf", label: "PDF" },
]

/**
 * Bloc « Actes » du back-office (lot E1) : génération des actes depuis les réponses,
 * relecture et modification du brouillon, puis publication comme document final.
 */
export function RequestActsAdmin({
  requestId,
  documentTypeId,
  acts,
  activeLinks,
  canGenerate,
  canPublish,
  isAdmin,
}: {
  requestId: string
  documentTypeId: string
  acts: AdminAct[]
  activeLinks: number
  canGenerate: boolean
  canPublish: boolean
  isAdmin: boolean
}) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [generating, setGenerating] = useState(false)
  const drafts = acts.filter((a) => a.status === "draft")
  const published = acts.filter((a) => a.status === "published")

  async function generate() {
    setGenerating(true)
    try {
      const result = await generateRequestActsAction({ requestId })
      if (!result.ok) return void toast.error(result.error)
      const { created, skipped } = result.data
      toast.success(
        created > 0
          ? `${created} acte${created > 1 ? "s" : ""} généré${created > 1 ? "s" : ""} en brouillon`
          : "Tous les actes ont déjà un brouillon"
      )
      if (created > 0 && skipped > 0) toast.info(`${skipped} brouillon${skipped > 1 ? "s" : ""} existant${skipped > 1 ? "s" : ""} conservé${skipped > 1 ? "s" : ""}`)
      router.refresh()
    } catch {
      toast.error("Erreur lors de la génération")
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <h3 className="font-serif text-lg font-semibold mb-1 flex items-center gap-2">
        <FileSignature className="h-5 w-5 text-primary" aria-hidden="true" /> Actes à générer
      </h3>
      <p className="mb-3 text-xs text-muted-foreground">
        Pré-remplis depuis le questionnaire. Relisez chaque brouillon avant de le publier : le client ne voit l&apos;acte
        qu&apos;une fois publié dans « Documents à livrer ».
      </p>

      {activeLinks === 0 ? (
        <p className="text-sm text-muted-foreground">
          Aucun modèle d&apos;acte n&apos;est rattaché à cette démarche.
          {isAdmin && (
            <>
              {" "}
              <Link href={`/admin/demarches/${documentTypeId}/actes`} className="text-primary underline">
                Rattacher des modèles
              </Link>
            </>
          )}
        </p>
      ) : canGenerate ? (
        <Button type="button" className="w-full sm:w-auto" onClick={generate} disabled={!hydrated || generating}>
          {generating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wand2 className="h-4 w-4" aria-hidden="true" />}
          Générer les actes
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">La génération s&apos;ouvre une fois la demande soumise (ni brouillon, ni rejetée).</p>
      )}

      {drafts.length > 0 && (
        <ul className="mt-4 space-y-3">
          {drafts.map((act) => (
            <ActDraft key={`${act.id}-${new Date(act.updatedAt).getTime()}`} requestId={requestId} act={act} canPublish={canPublish} />
          ))}
        </ul>
      )}

      {published.length > 0 && (
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-xs font-medium text-muted-foreground">Actes publiés</p>
          <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
            {published.map((act) => (
              <li key={act.id}>
                {act.label} — publié le {formatDateTime(act.publishedAt ?? act.updatedAt)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function ActDraft({ requestId, act, canPublish }: { requestId: string; act: AdminAct; canPublish: boolean }) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [label, setLabel] = useState(act.label)
  const [format, setFormat] = useState<"docx" | "pdf">(act.format)
  const [content, setContent] = useState(act.content)
  const [busy, setBusy] = useState<null | "save" | "publish" | "discard" | "regenerate">(null)
  const [confirm, confirmDialog] = useConfirm()

  const dirty = label !== act.label || format !== act.format || content !== act.content
  const missing = remainingMissing(content, act.missing)

  async function run<T>(kind: NonNullable<typeof busy>, task: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, success: string) {
    setBusy(kind)
    try {
      const result = await task()
      if (!result.ok) {
        toast.error(result.error)
        return false
      }
      toast.success(success)
      router.refresh()
      return true
    } catch {
      toast.error("Erreur, réessayez")
      return false
    } finally {
      setBusy(null)
    }
  }

  const save = () => run("save", () => updateRequestActAction({ id: act.id, label, format, content }), "Brouillon enregistré")

  async function publish() {
    if (dirty) return void toast.error("Enregistrez vos modifications avant de publier")
    let allowIncomplete = false
    if (missing.length > 0) {
      const ok = await confirm({
        title: "Publier un acte incomplet ?",
        description: `Il reste ${missing.length} valeur(s) à compléter : ${missing.map((m) => m.placeholder).join(", ")}.`,
        confirmLabel: "Publier quand même",
        destructive: true,
      })
      if (!ok) return
      allowIncomplete = true
    } else {
      const ok = await confirm({
        title: `Publier « ${act.label} » ?`,
        description: "Le client pourra le télécharger.",
        confirmLabel: "Publier l'acte",
      })
      if (!ok) return
    }
    await run("publish", () => publishRequestActAction({ id: act.id, allowIncomplete }), "Acte publié dans les documents à livrer")
  }

  async function regenerate() {
    const templateLinkId = act.linkId
    if (!templateLinkId) return
    const ok = await confirm({
      title: "Régénérer depuis le modèle ?",
      description: "Les modifications de ce brouillon seront perdues.",
      confirmLabel: "Régénérer",
      destructive: true,
    })
    if (!ok) return
    await run("regenerate", () => generateRequestActsAction({ requestId, templateLinkId, overwrite: true }), "Brouillon régénéré")
  }

  async function discard() {
    const ok = await confirm({
      title: `Supprimer le brouillon « ${act.label} » ?`,
      confirmLabel: "Supprimer le brouillon",
      destructive: true,
    })
    if (!ok) return
    await run("discard", () => discardRequestActAction(act.id), "Brouillon supprimé")
  }

  const disabled = !hydrated || busy !== null

  return (
    <li className="rounded-lg border border-border p-3 text-sm">
      {confirmDialog}
      <details>
        <summary className="cursor-pointer font-medium text-foreground">
          {act.label}
          <span className="ml-2 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">Brouillon</span>
          {missing.length > 0 && (
            <span className="ml-1 text-[11px] text-destructive">
              {missing.length} valeur{missing.length > 1 ? "s" : ""} à compléter
            </span>
          )}
        </summary>
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`act-label-${act.id}`}>Nom du document</Label>
              <Input id={`act-label-${act.id}`} value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`act-format-${act.id}`}>Format publié</Label>
              <Select items={FORMAT_ITEMS} value={format} onValueChange={(v) => (v === "pdf" || v === "docx") && setFormat(v)}>
                <SelectTrigger id={`act-format-${act.id}`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FORMAT_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {missing.length > 0 && (
            <p className="flex items-start gap-1.5 rounded-md bg-warning/15 p-2 text-xs text-foreground">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              À compléter dans le texte : {missing.map((m) => m.placeholder).join(", ")}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`act-content-${act.id}`}>Texte de l&apos;acte</Label>
            <Textarea
              id={`act-content-${act.id}`}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={16}
              className="font-mono text-xs"
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Modifié le {formatDateTime(act.updatedAt)}
            {act.updatedByName ? ` par ${act.updatedByName}` : ""} ·{" "}
            <a href={`/api/acts/${act.id}?format=docx`} className="inline-flex items-center gap-1 text-primary hover:underline">
              <Download className="h-3 w-3" aria-hidden="true" /> Word
            </a>{" "}
            ·{" "}
            <a href={`/api/acts/${act.id}?format=pdf`} className="inline-flex items-center gap-1 text-primary hover:underline">
              <Download className="h-3 w-3" aria-hidden="true" /> PDF
            </a>{" "}
            (version enregistrée)
          </p>

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={save} disabled={disabled || !dirty}>
              {busy === "save" ? "Enregistrement…" : "Enregistrer"}
            </Button>
            {canPublish && (
              <Button type="button" size="sm" variant="outline" onClick={publish} disabled={disabled}>
                <Send className="h-3.5 w-3.5" aria-hidden="true" /> {busy === "publish" ? "Publication…" : "Publier"}
              </Button>
            )}
            {act.linkId && (
              <Button type="button" size="sm" variant="ghost" onClick={regenerate} disabled={disabled}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Régénérer
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={discard} disabled={disabled}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Supprimer
            </Button>
          </div>
          {!canPublish && (
            <p className="text-xs text-muted-foreground">
              Publication possible une fois les pièces reçues (demande soumise, en cours, en attente d&apos;informations ou terminée).
            </p>
          )}
        </div>
      </details>
    </li>
  )
}
