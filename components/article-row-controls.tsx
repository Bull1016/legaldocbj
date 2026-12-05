"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Edit2, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { archiveResourceArticleAction, setArticlePublishedAction } from "@/app/actions/content"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { RowActionsMenu } from "@/components/row-actions-menu"
import { StatusSwitch } from "@/components/status-switch"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

type ArticleRow = { id: string; title: string; published: boolean }

/** Colonne « État » : publié / brouillon. */
export function ArticlePublishedSwitch({ article }: { article: ArticleRow }) {
  return (
    <StatusSwitch
      checked={article.published}
      label={`Article « ${article.title} » publié`}
      onLabel="Publié"
      offLabel="Brouillon"
      confirmTitle={(next) => (next ? "Publier cet article ?" : "Repasser cet article en brouillon ?")}
      confirmDescription={(next) =>
        next
          ? `« ${article.title} » apparaîtra dans le centre de ressources (/ressources).`
          : `« ${article.title} » sera retiré du centre de ressources (/ressources).`
      }
      confirmLabel={(next) => (next ? "Publier" : "Repasser en brouillon")}
      successMessage={(next) => (next ? "Article publié" : "Article repassé en brouillon")}
      onConfirm={(next) => setArticlePublishedAction(article.id, next)}
    />
  )
}

/** Colonne « Actions » : modifier, supprimer (archivage). */
export function ArticleRowActions({ article }: { article: ArticleRow }) {
  const router = useRouter()
  const [confirmOpen, setConfirmOpen] = useState(false)

  async function archive() {
    try {
      const result = await archiveResourceArticleAction(article.id)
      if (!result.ok) {
        toast.error(result.error)
        return false
      }
      toast.success("Article supprimé")
      router.refresh()
    } catch {
      toast.error("Une erreur est survenue")
      return false
    }
  }

  return (
    <>
      <RowActionsMenu label={`Actions pour « ${article.title} »`}>
        <DropdownMenuItem render={<Link href={`/admin/articles/${article.id}`} />}>
          <Edit2 aria-hidden="true" /> Modifier
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => setConfirmOpen(true)}>
          <Trash2 aria-hidden="true" /> Supprimer
        </DropdownMenuItem>
      </RowActionsMenu>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Supprimer cet article ?"
        description={`« ${article.title} » sera retiré de la liste et du centre de ressources. Son adresse ne sera plus accessible.`}
        confirmLabel="Supprimer"
        destructive
        onConfirm={archive}
      />
    </>
  )
}
