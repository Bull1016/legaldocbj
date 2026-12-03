"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Download, FileText, Sparkles, Check } from "lucide-react"

export type LibraryTemplate = {
  id: number
  title: string
  category: string
  description: string | null
  isFree: boolean
  fields: { key: string; label: string; placeholder?: string }[]
  /** null : modèle réservé aux abonnés, texte non transmis. */
  templateText: string | null
}

export function TemplateLibrary({ templates }: { templates: LibraryTemplate[] }) {
  const [selectedTemplate, setSelectedTemplate] = useState(templates[0])
  const [formData, setFormData] = useState<Record<string, string>>({})
  const [previewText, setPreviewText] = useState("")

  function handleFieldChange(key: string, val: string) {
    const updated = { ...formData, [key]: val }
    setFormData(updated)
    generateDocument(selectedTemplate, updated)
  }

  function generateDocument(template: LibraryTemplate, data: Record<string, string>) {
    if (template.templateText === null) return
    let text = template.templateText
    template.fields.forEach((f) => {
      const val = data[f.key] || `[${f.label}]`
      text = text.replaceAll(`{{${f.key}}}`, val)
    })
    text = text.replaceAll("{{date}}", new Date().toLocaleDateString("fr-FR"))
    setPreviewText(text)
  }

  function handleSelectTemplate(t: LibraryTemplate) {
    setSelectedTemplate(t)
    setFormData({})
    generateDocument(t, {})
  }

  function handleDownload() {
    if (selectedTemplate.templateText === null) return
    let textToDownload = previewText
    if (!textToDownload) {
      textToDownload = selectedTemplate.templateText
      selectedTemplate.fields.forEach((f) => {
        const val = formData[f.key] || `[${f.label}]`
        textToDownload = textToDownload.replaceAll(`{{${f.key}}}`, val)
      })
      textToDownload = textToDownload.replaceAll("{{date}}", new Date().toLocaleDateString("fr-FR"))
    }
    const element = document.createElement("a")
    const file = new Blob([textToDownload], { type: "text/plain;charset=utf-8" })
    element.href = URL.createObjectURL(file)
    element.download = `${selectedTemplate.title.replaceAll(" ", "_")}.txt`
    document.body.appendChild(element)
    element.click()
    document.body.removeChild(element)
  }

  return (
    <>
        <div className="mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-primary/10 text-primary rounded-full text-xs font-semibold mb-3 border border-primary/20">
            <Sparkles className="w-4 h-4" /> Modèles Juridiques Personnalisables
          </div>
          <h1 className="text-3xl font-extrabold text-foreground">Bibliothèque de Modèles &amp; Actes Juridiques</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Sélectionnez un modèle, renseignez vos informations et téléchargez votre document prêt à l&apos;emploi.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Template Selection List */}
          <div className="space-y-4">
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <FileText className="w-5 h-5 text-primary" /> Modèles Disponibles
            </h2>
            {templates.map((tmpl) => (
              <Card
                key={tmpl.id}
                role="button"
                tabIndex={0}
                aria-pressed={selectedTemplate.id === tmpl.id}
                onClick={() => handleSelectTemplate(tmpl)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    handleSelectTemplate(tmpl)
                  }
                }}
                className={`cursor-pointer transition-all border focus:outline-none focus:ring-2 focus:ring-primary ${
                  selectedTemplate.id === tmpl.id
                    ? "border-primary bg-primary/5 ring-1 ring-primary shadow-sm"
                    : "border-border hover:border-muted-foreground/40 bg-card"
                }`}
              >
                <CardHeader className="p-4">
                  <div className="flex justify-between items-start">
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {tmpl.category}
                    </span>
                    {tmpl.isFree ? (
                      <span className="text-xs font-semibold text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/30">
                        Gratuit
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/30">
                        Abonnés
                      </span>
                    )}
                  </div>
                  <CardTitle className="text-base font-bold text-foreground mt-2">{tmpl.title}</CardTitle>
                  <CardDescription className="text-xs text-muted-foreground line-clamp-2 mt-1">
                    {tmpl.description}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>

          {/* Document Editor & Preview */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="shadow-sm">
              <CardHeader className="bg-sidebar text-sidebar-foreground rounded-t-xl py-5 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-lg font-bold">{selectedTemplate.title}</CardTitle>
                  <CardDescription className="text-sidebar-foreground/60 text-xs mt-1">
                    Personnalisez les champs ci-dessous pour mettre à jour l&apos;acte.
                  </CardDescription>
                </div>
                <Button
                  onClick={handleDownload}
                  disabled={selectedTemplate.templateText === null}
                  variant="secondary"
                  className="gap-2 font-semibold shrink-0"
                >
                  <Download className="w-4 h-4" /> Télécharger (.txt)
                </Button>
              </CardHeader>
              <CardContent className="p-6 space-y-6">
                {selectedTemplate.templateText === null ? (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-6 text-center text-sm">
                    <p className="font-semibold">Modèle réservé aux entreprises abonnées</p>
                    <p className="mt-1 text-muted-foreground">
                      Les offres Pack Confort et Sérénité Pro donnent accès à toute la bibliothèque.
                    </p>
                    <Link href="/abonnements" className="mt-4 inline-block font-medium text-primary underline underline-offset-2">
                      Voir les abonnements
                    </Link>
                  </div>
                ) : (
                <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-muted/40 p-4 rounded-xl border border-border">
                  {selectedTemplate.fields.map((f) => (
                    <div key={f.key} className="space-y-1.5">
                      <Label className="text-xs font-semibold text-muted-foreground">{f.label}</Label>
                      <Input
                        placeholder={f.placeholder}
                        value={formData[f.key] || ""}
                        onChange={(e) => handleFieldChange(f.key, e.target.value)}
                        className="bg-card"
                      />
                    </div>
                  ))}
                </div>

                {/* Realtime Document Text Preview */}
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-muted-foreground flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-success" /> Prévisualisation du Document :
                  </Label>
                  <Textarea
                    readOnly
                    value={previewText || selectedTemplate.templateText}
                    className="min-h-[350px] font-mono text-xs bg-sidebar text-sidebar-foreground p-4 rounded-xl leading-relaxed border-none shadow-inner"
                  />
                </div>
                </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
    </>
  )
}
