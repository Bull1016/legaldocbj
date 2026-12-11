"use client"

import Link from "next/link"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { CheckCircle2, Send, Loader2 } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { createLegalAdviceAction } from "@/app/actions/legal-advice"
import { useHydrated } from "@/lib/use-hydrated"

// Valeur enregistrée → libellé affiché (SelectValue affiche le libellé grâce à `items`).
const LEGAL_DOMAINS: Record<string, string> = {
  "Droit des Sociétés / OHADA": "Droit des Sociétés / OHADA",
  "Fiscalité & Impôts": "Fiscalité & Impôts Béninois",
  "Droit du Travail & CNSS": "Droit du Travail & CNSS",
  "Rédaction de Contrats": "Rédaction de Contrats & Baux",
  "Propriété Intellectuelle (OAPI)": "Propriété Intellectuelle (OAPI)",
}

/** Formulaire de demande de conseil (crée la question dans l'espace client). */
export function LegalAdviceForm() {
  const router = useRouter()
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")
  const [quotaReached, setQuotaReached] = useState(false)
  const hydrated = useHydrated()
  const [formData, setFormData] = useState({
    subject: "",
    category: "Droit des Sociétés / OHADA",
    description: "",
  })

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!formData.subject.trim() || !formData.description.trim()) return
    setLoading(true)
    setErrorMsg("")
    setQuotaReached(false)

    try {
      const res = await createLegalAdviceAction(formData)
      if (!res.success && res.code === "unauthorized") {
        router.push("/sign-in?next=/conseil-juridique")
        return
      }
      if (!res.success) {
        setQuotaReached(res.code === "quota_reached")
        setErrorMsg(res.error)
        return
      }
      setSubmitted(true)
    } catch {
      setErrorMsg("Une erreur s'est produite lors de l'envoi. Réessayez dans un instant.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      {!submitted ? (
        <Card className="shadow-sm">
          <CardHeader className="bg-sidebar text-sidebar-foreground rounded-t-xl py-6">
            <CardTitle className="text-lg font-bold">Soumettre une Demande de Conseil</CardTitle>
            <CardDescription className="text-sidebar-foreground/60 text-xs">
              Remplissez ce formulaire détaillé pour obtenir une consultation adaptée.
            </CardDescription>
          </CardHeader>
          <form onSubmit={handleSubmit}>
            <CardContent className="p-6 space-y-5">
              <div className="space-y-1.5">
                <Label id="advice-category-label" className="text-xs font-semibold text-muted-foreground">Domaine juridique</Label>
                <Select
                  items={LEGAL_DOMAINS}
                  value={formData.category}
                  onValueChange={(val) => {
                    if (val) setFormData({ ...formData, category: val })
                  }}
                >
                  <SelectTrigger aria-labelledby="advice-category-label" className="w-full bg-card">
                    <SelectValue placeholder="Sélectionnez le domaine" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(LEGAL_DOMAINS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="advice-subject" className="text-xs font-semibold text-muted-foreground">Sujet de votre question</Label>
                <Input
                  id="advice-subject"
                  name="subject"
                  autoComplete="off"
                  required
                  placeholder="Ex. : cession de parts sociales dans une SARL…"
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  className="bg-card"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="advice-description" className="text-xs font-semibold text-muted-foreground">Description détaillée de votre situation</Label>
                <Textarea
                  id="advice-description"
                  name="description"
                  required
                  rows={6}
                  placeholder="Expliquez en détail votre situation, les faits et votre besoin de conseil…"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="bg-card"
                />
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs text-destructive font-medium">
                  {errorMsg}
                  {quotaReached && (
                    <>
                      {" "}
                      <Link href="/abonnements" className="underline underline-offset-2">
                        Voir les abonnements
                      </Link>
                    </>
                  )}
                </p>
              )}
            </CardContent>
            <CardFooter className="bg-muted/40 border-t p-4 rounded-b-xl flex justify-between">
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                Incluse dans les{" "}
                <Link href="/abonnements" className="font-medium text-foreground underline underline-offset-2">
                  abonnements
                </Link>
              </span>
              <Button type="submit" disabled={loading || !hydrated} className="font-semibold gap-2">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
                {loading ? "Envoi…" : "Envoyer ma demande"}
              </Button>
            </CardFooter>
          </form>
        </Card>
      ) : (
        <Card role="status" className="border-success/30 shadow-sm bg-card p-8 text-center space-y-4">
          <CheckCircle2 className="w-16 h-16 text-success mx-auto" aria-hidden="true" />
          <h2 className="text-2xl font-bold text-foreground">Demande transmise avec succès !</h2>
          <p className="text-muted-foreground text-sm max-w-md mx-auto">
            Votre demande a bien été enregistrée dans votre compte. Nos juristes l&apos;examineront dans les meilleurs délais.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link href="/dashboard/conseils" className={buttonVariants()}>
              Suivre mes questions
            </Link>
            <Button onClick={() => setSubmitted(false)} variant="outline">
              Poser une autre question
            </Button>
          </div>
        </Card>
      )}
    </>
  )
}
