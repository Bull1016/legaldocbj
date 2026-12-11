"use client"

import { useRef, useState } from "react"
import { useConfirm } from "@/components/confirm-dialog"
import { useRouter } from "next/navigation"
import { upload } from "@vercel/blob/client"
import { toast } from "sonner"
import { Download, FileCheck2, Loader2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { addDeliverableAction, archiveDeliverableAction } from "@/app/actions/deliverables"
import { useHydrated } from "@/lib/use-hydrated"
import { formatFileSize } from "@/lib/utils"
import { formatDate, formatDateTime } from "@/lib/format"

export type AdminDeliverable = {
  id: string
  label: string
  fileName: string
  size: number
  createdAt: Date
  archivedAt: Date | null
  uploadedByName: string | null
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const ACCEPTED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]

/** Bloc « Documents à livrer » du back-office : dépôt, liste et retrait des documents finaux. */
export function RequestDeliverablesAdmin({
  requestId,
  canUpload,
  deliverables,
}: {
  /** UUID public de la demande. */
  requestId: string
  /** Faux pour un brouillon client ou une demande rejetée. */
  canUpload: boolean
  deliverables: AdminDeliverable[]
}) {
  const router = useRouter()
  const hydrated = useHydrated()
  const fileInput = useRef<HTMLInputElement>(null)
  const [label, setLabel] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [sending, setSending] = useState(false)
  const [archiving, setArchiving] = useState<string | null>(null)
  const [confirm, confirmDialog] = useConfirm()

  const active = deliverables.filter((d) => !d.archivedAt)
  const archived = deliverables.filter((d) => d.archivedAt)

  function pickFile(selected: File | undefined) {
    if (!selected) return setFile(null)
    if (!ACCEPTED_TYPES.includes(selected.type)) {
      toast.error("Formats acceptés : PDF, JPEG, PNG ou Word (.docx)")
      if (fileInput.current) fileInput.current.value = ""
      return setFile(null)
    }
    if (selected.size > MAX_UPLOAD_BYTES) {
      toast.error("Le fichier dépasse 10 Mo")
      if (fileInput.current) fileInput.current.value = ""
      return setFile(null)
    }
    setFile(selected)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!file) return
    setSending(true)
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100)
      const blob = await upload(`deliverables/${requestId}/${crypto.randomUUID()}-${safeName}`, file, {
        access: "private",
        handleUploadUrl: "/api/uploads",
        contentType: file.type,
      })
      const result = await addDeliverableAction({ requestId, label, fileUrl: blob.url, fileName: file.name })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(`« ${label.trim()} » déposé`)
      setLabel("")
      setFile(null)
      if (fileInput.current) fileInput.current.value = ""
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Échec du dépôt")
    } finally {
      setSending(false)
    }
  }

  async function handleArchive(deliverable: AdminDeliverable) {
    const ok = await confirm({
      title: `Retirer « ${deliverable.label} » ?`,
      description: "Le client ne pourra plus le télécharger.",
      confirmLabel: "Retirer le document",
      destructive: true,
    })
    if (!ok) return
    setArchiving(deliverable.id)
    try {
      const result = await archiveDeliverableAction(deliverable.id)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Document retiré")
      router.refresh()
    } catch {
      toast.error("Erreur lors du retrait")
    } finally {
      setArchiving(null)
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      {confirmDialog}
      <h3 className="font-serif text-lg font-semibold mb-3 flex items-center gap-2">
        <FileCheck2 className="h-5 w-5 text-primary" aria-hidden="true" /> Documents à livrer
      </h3>

      {active.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun document final déposé pour le moment.</p>
      ) : (
        <ul className="space-y-2">
          {active.map((d) => (
            <li key={d.id} className="rounded-lg border border-border p-3 text-sm">
              <p className="font-medium text-foreground">{d.label}</p>
              <p className="text-xs text-muted-foreground break-all">
                {d.fileName} · {formatFileSize(d.size)}
              </p>
              <p className="text-xs text-muted-foreground">
                Déposé le {formatDateTime(d.createdAt)}
                {d.uploadedByName ? ` par ${d.uploadedByName}` : ""}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a
                  href={`/api/documents/${d.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" /> Télécharger
                </a>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-auto px-1.5 py-0.5 text-xs text-destructive"
                  disabled={!hydrated || archiving === d.id}
                  onClick={() => handleArchive(d)}
                >
                  {archiving === d.id ? "Retrait…" : "Retirer"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <details className="mt-3 text-xs text-muted-foreground">
          <summary className="cursor-pointer">Documents retirés ({archived.length})</summary>
          <ul className="mt-2 space-y-1">
            {archived.map((d) => (
              <li key={d.id}>
                <a href={`/api/documents/${d.id}`} className="hover:underline">
                  {d.label}
                </a>{" "}
                — retiré le {formatDate(d.archivedAt as Date)}
              </li>
            ))}
          </ul>
        </details>
      )}

      {canUpload ? (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3 border-t border-border pt-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="deliverable-label">Nom du document</Label>
            <Input
              id="deliverable-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ex. Extrait RCCM"
              maxLength={120}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="deliverable-file">Fichier (PDF, image ou Word, 10 Mo max.)</Label>
            <Input
              id="deliverable-file"
              ref={fileInput}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.docx"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={!hydrated || sending || !file || label.trim().length < 2}
          >
            {sending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Dépôt en cours…
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" aria-hidden="true" /> Déposer le document
              </>
            )}
          </Button>
        </form>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">
          Le dépôt est fermé pour un brouillon ou une demande rejetée.
        </p>
      )}
    </div>
  )
}
