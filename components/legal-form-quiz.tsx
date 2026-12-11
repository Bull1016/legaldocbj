"use client"

import Link from "next/link"
import { useState } from "react"
import { CheckCircle2, ArrowRight, RotateCcw, Building2 } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

const QUESTIONS = [
  {
    id: "associates",
    question: "Combien d'associés / fondateurs comptez-vous avoir ?",
    options: [
      { value: "single", label: "Je me lance seul (1 seul associé/exploitant)" },
      { value: "multiple", label: "Nous sommes plusieurs associés (2 ou plus)" },
    ],
  },
  {
    id: "capital",
    question: "Quel est le montant prévisionnel du capital social initial ?",
    options: [
      { value: "low", label: "Moins de 100 000 FCFA (ou sans capital minimum obligatoire)" },
      { value: "medium", label: "Entre 100 000 FCFA et 10 000 000 FCFA" },
      { value: "high", label: "Plus de 10 000 000 FCFA" },
    ],
  },
  {
    id: "liability",
    question: "Quelle protection du patrimoine personnel recherchez-vous ?",
    options: [
      { value: "limited", label: "Responsabilité limitée au montant des apports (Patrimoine personnel protégé)" },
      { value: "unlimited", label: "Responsabilité illimitée (Simplicité de gestion, entreprise individuelle)" },
    ],
  },
  {
    id: "investment",
    question: "Prévoyez-vous d'ouvrir le capital à des investisseurs ou levées de fonds à moyen terme ?",
    options: [
      { value: "yes", label: "Oui, entrée possible d'investisseurs ou associés sous statut flexible" },
      { value: "no", label: "Non, gestion classique et familiale" },
    ],
  },
]

export function LegalFormQuiz() {
  const [currentStep, setCurrentStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [result, setResult] = useState<{ form: string; title: string; desc: string; forme: string } | null>(null)

  function handleSelect(val: string) {
    setAnswers({ ...answers, [QUESTIONS[currentStep].id]: val })
  }

  function handleNext() {
    if (currentStep < QUESTIONS.length - 1) {
      setCurrentStep(currentStep + 1)
    } else {
      calculateResult()
    }
  }

  function calculateResult() {
    const { associates, capital, liability, investment } = answers

    if (associates === "single") {
      if (liability === "unlimited") {
        setResult({
          form: "Établissement (Entreprise Individuelle)",
          title: "Établissement / Établissement Personnel",
          desc: "Idéal pour débuter rapidement avec une structure très simple, sans exigence de capital minimum, parfait pour les commerçants et prestataires solo.",
          forme: "Établissement",
        })
      } else if (investment === "yes") {
        setResult({
          form: "SASU (Société par Actions Simplifiée Unipersonnelle)",
          title: "SASU (OHADA)",
          desc: "Excellente flexibilité statutaire pour un entrepreneur solo ambitionnant d'accueillir rapidement des investisseurs.",
          forme: "SASU",
        })
      } else {
        setResult({
          form: "SUARL (SARL Unipersonnelle)",
          title: "SUARL (OHADA)",
          desc: "La forme juridique la plus populaire et sécurisante au Bénin pour un associé unique. Votre responsabilité est strictement limitée à vos apports.",
          forme: "SUARL",
        })
      }
    } else {
      if (investment === "yes" || capital === "high") {
        setResult({
          form: "SAS (Société par Actions Simplifiée) ou SA",
          title: "SAS / SA (OHADA)",
          desc: "Parfaitement adaptée pour les projets d'envergure, les startups en levée de fonds et les entreprises cherchant une gouvernance sur-mesure.",
          forme: "SAS",
        })
      } else {
        setResult({
          form: "SARL (Société à Responsabilité Limitée)",
          title: "SARL Pluripersonnelle (OHADA)",
          desc: "Le cadre de référence récurant pour les PME béninoises entre plusieurs associés, offrant une protection juridique équilibrée.",
          forme: "SARL",
        })
      }
    }
  }

  function handleReset() {
    setCurrentStep(0)
    setAnswers({})
    setResult(null)
  }

  const currentQ = QUESTIONS[currentStep]

  return (
    <>
    {!result ? (
      <Card className="shadow-sm">
        <CardHeader className="bg-sidebar text-sidebar-foreground rounded-t-xl py-5">
          <div className="flex justify-between items-center text-xs text-sidebar-foreground/60 font-medium">
            <span>Question {currentStep + 1} sur {QUESTIONS.length}</span>
            <span>{Math.round(((currentStep + 1) / QUESTIONS.length) * 100)}%</span>
          </div>
          <div className="w-full bg-sidebar-border h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className="bg-success h-full transition-[width] duration-300"
              style={{ width: `${((currentStep + 1) / QUESTIONS.length) * 100}%` }}
            />
          </div>
          <CardTitle className="text-lg font-bold mt-4">{currentQ.question}</CardTitle>
        </CardHeader>
        <CardContent className="p-6">
          <RadioGroup value={answers[currentQ.id] || ""} onValueChange={handleSelect} className="space-y-3">
            {currentQ.options.map((opt) => (
              <label
                key={opt.value}
                htmlFor={opt.value}
                className={`flex items-center gap-3 p-4 rounded-xl border transition-[border-color,background-color,box-shadow] cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
                  answers[currentQ.id] === opt.value
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border hover:border-muted-foreground/40 bg-card"
                }`}
              >
                <RadioGroupItem value={opt.value} id={opt.value} />
                <span className="text-foreground text-sm font-medium flex-1">{opt.label}</span>
              </label>
            ))}
          </RadioGroup>
        </CardContent>
        <CardFooter className="bg-muted/40 border-t p-4 flex justify-between rounded-b-xl">
          <Button
            variant="outline"
            onClick={() => setCurrentStep(Math.max(0, currentStep - 1))}
            disabled={currentStep === 0}
          >
            Précédent
          </Button>
          <Button
            onClick={handleNext}
            disabled={!answers[currentQ.id]}
          >
            {currentStep === QUESTIONS.length - 1 ? "Voir le résultat" : "Suivant"} <ArrowRight className="w-4 h-4 ml-1" aria-hidden="true" />
          </Button>
        </CardFooter>
      </Card>
    ) : (
      <Card role="status" className="border-primary/30 shadow-md bg-card">
        <CardHeader className="bg-primary text-primary-foreground rounded-t-xl text-center py-8">
          <Building2 className="w-12 h-12 text-primary-foreground/60 mx-auto mb-2" aria-hidden="true" />
          <CardTitle className="text-2xl font-bold">Statut Recommandé : {result.title}</CardTitle>
        </CardHeader>
        <CardContent className="p-6 space-y-4">
          <div className="p-4 bg-primary/5 rounded-xl border border-primary/20 text-foreground">
            <p className="font-medium text-sm leading-relaxed">{result.desc}</p>
          </div>
          <div className="space-y-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-success" />
              <span>Conforme à la législation OHADA en République du Bénin</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-success" />
              <span>Obtention rapide du RCCM, IFU et numéro CNSS</span>
            </div>
          </div>
        </CardContent>
        <CardFooter className="p-6 bg-muted/40 border-t flex flex-col gap-3 rounded-b-xl">
          <Link href={`/services/creation-entreprise/commencer?forme=${encodeURIComponent(result.forme)}`} className={buttonVariants({ className: "w-full py-6 text-base font-bold rounded-xl" })}>
            Lancer la création de mon entreprise
          </Link>
          <Button variant="ghost" onClick={handleReset} className="text-xs text-muted-foreground flex items-center justify-center gap-1">
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Recommencer le test
          </Button>
        </CardFooter>
      </Card>
    )}
    </>
  )
}
