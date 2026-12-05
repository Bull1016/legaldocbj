"use client"

import { useState } from "react"
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { Markdown } from "@tiptap/markdown"
import { Placeholder } from "@tiptap/extensions"
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Undo2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { cleanEditorMarkdown, isAllowedLink } from "@/lib/markdown"
import { cn } from "@/lib/utils"

/**
 * Éditeur de texte enrichi qui lit et produit du **Markdown** (rendu public par `components/markdown.tsx`).
 * Seuls les éléments que ce rendu affiche sont proposés : titres de section (##, ###), gras, italique,
 * listes, citation, séparateur et liens. Le HTML n'est jamais produit ni conservé.
 */
export function MarkdownEditor({
  id,
  value,
  onChange,
  placeholder,
  invalid,
  labelledBy,
}: {
  id?: string
  /** Markdown initial : lu au montage seulement (composant non contrôlé ensuite). */
  value: string
  onChange: (markdown: string) => void
  placeholder?: string
  invalid?: boolean
  labelledBy?: string
}) {
  const editor = useEditor({
    // Rendu côté client uniquement : évite un écart d'hydratation.
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        // Sans équivalent dans le rendu Markdown public (pas de GFM) : désactivés.
        strike: false,
        underline: false,
        code: false,
        codeBlock: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          isAllowedUri: (url) => isAllowedLink(url),
        },
      }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
      Markdown,
    ],
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        role: "textbox",
        "aria-multiline": "true",
        ...(labelledBy ? { "aria-labelledby": labelledBy } : {}),
        ...(invalid ? { "aria-invalid": "true" } : {}),
        class: cn(
          "min-h-96 px-4 py-3 text-sm leading-relaxed outline-none",
          // Même rendu que la page publique (components/markdown.tsx).
          "[&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground",
          "[&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:font-serif [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1 [&_h3]:font-semibold",
          "[&_hr]:my-4 [&_li]:ml-5 [&_ol]:list-decimal [&_p]:my-2 [&_ul]:list-disc",
          "[&_p.is-editor-empty:first-child]:before:pointer-events-none [&_p.is-editor-empty:first-child]:before:float-left [&_p.is-editor-empty:first-child]:before:h-0 [&_p.is-editor-empty:first-child]:before:text-muted-foreground [&_p.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]"
        ),
      },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : cleanEditorMarkdown(editor.getMarkdown())),
  })

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-input bg-transparent transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
        invalid && "border-destructive ring-3 ring-destructive/20"
      )}
    >
      {editor ? (
        <Toolbar editor={editor} />
      ) : (
        <div className="h-10 border-b bg-muted/40" aria-hidden="true" />
      )}
      {editor ? (
        <EditorContent editor={editor} />
      ) : (
        <div className="min-h-96 px-4 py-3 text-sm text-muted-foreground">Chargement de l&apos;éditeur…</div>
      )}
    </div>
  )
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      blockquote: e.isActive("blockquote"),
      link: e.isActive("link"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  })
  // `key` remonte la boîte à chaque ouverture : l'adresse est relue depuis la sélection.
  const [link, setLink] = useState({ open: false, href: "", key: 0 })

  function openLinkDialog() {
    const href = (editor.getAttributes("link").href as string | undefined) ?? ""
    setLink((l) => ({ open: true, href, key: l.key + 1 }))
  }

  const chain = () => editor.chain().focus()

  return (
    <div role="toolbar" aria-label="Mise en forme" className="flex flex-wrap items-center gap-0.5 border-b bg-muted/40 p-1">
      <ToolButton label="Titre de section" active={state.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
        <Heading2 />
      </ToolButton>
      <ToolButton label="Sous-titre" active={state.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
        <Heading3 />
      </ToolButton>
      <Separator orientation="vertical" className="mx-1 h-5" />
      <ToolButton label="Gras" active={state.bold} onClick={() => chain().toggleBold().run()}>
        <Bold />
      </ToolButton>
      <ToolButton label="Italique" active={state.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic />
      </ToolButton>
      <Separator orientation="vertical" className="mx-1 h-5" />
      <ToolButton label="Liste à puces" active={state.bulletList} onClick={() => chain().toggleBulletList().run()}>
        <List />
      </ToolButton>
      <ToolButton label="Liste numérotée" active={state.orderedList} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered />
      </ToolButton>
      <ToolButton label="Citation" active={state.blockquote} onClick={() => chain().toggleBlockquote().run()}>
        <Quote />
      </ToolButton>
      <ToolButton label="Séparateur" onClick={() => chain().setHorizontalRule().run()}>
        <Minus />
      </ToolButton>
      <Separator orientation="vertical" className="mx-1 h-5" />
      <ToolButton label={state.link ? "Modifier le lien" : "Insérer un lien"} active={state.link} onClick={openLinkDialog}>
        <Link2 />
      </ToolButton>
      {state.link && (
        <ToolButton label="Retirer le lien" onClick={() => chain().extendMarkRange("link").unsetLink().run()}>
          <Link2Off />
        </ToolButton>
      )}
      <div className="ml-auto flex items-center gap-0.5">
        <ToolButton label="Annuler" disabled={!state.canUndo} onClick={() => chain().undo().run()}>
          <Undo2 />
        </ToolButton>
        <ToolButton label="Rétablir" disabled={!state.canRedo} onClick={() => chain().redo().run()}>
          <Redo2 />
        </ToolButton>
      </div>
      <LinkDialog
        key={link.key}
        editor={editor}
        initialHref={link.href}
        open={link.open}
        onOpenChange={(open) => setLink((l) => ({ ...l, open }))}
      />
    </div>
  )
}

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactElement
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled}
      // Garde la sélection de l'éditeur au clic.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn("[&_svg]:size-4", active && "bg-accent text-accent-foreground")}
    >
      {children}
    </Button>
  )
}

function LinkDialog({
  editor,
  initialHref,
  open,
  onOpenChange,
}: {
  editor: Editor
  initialHref: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [url, setUrl] = useState(initialHref)
  const [error, setError] = useState<string | null>(null)

  function apply(e: React.FormEvent) {
    e.preventDefault()
    e.stopPropagation() // Ne pas soumettre le formulaire de l'article.
    const href = url.trim()
    if (!href) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run()
      onOpenChange(false)
      return
    }
    if (!isAllowedLink(href)) {
      setError("Adresse invalide : commencez par https://, mailto: ou / (page du site).")
      return
    }
    const { empty } = editor.state.selection
    const chain = editor.chain().focus().extendMarkRange("link")
    if (empty && !editor.isActive("link")) {
      // Pas de texte sélectionné : on insère l'adresse comme texte du lien.
      chain.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }).run()
    } else {
      chain.setLink({ href }).run()
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={apply} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Lien</DialogTitle>
            <DialogDescription>
              Sélectionnez d&apos;abord le texte à transformer en lien. Laissez vide pour retirer le lien.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="md-link-url">Adresse</Label>
            <Input
              id="md-link-url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value)
                setError(null)
              }}
              placeholder="https://… ou /services"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "md-link-error" : undefined}
              autoComplete="off"
            />
            {error && (
              <p id="md-link-error" className="text-xs text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit">Appliquer</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
