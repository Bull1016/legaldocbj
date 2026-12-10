"use client"

import { useCallback, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Lock, MailCheck } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { createRequest } from "@/app/actions/requests"
import { authClient, authErrorMessage } from "@/lib/auth-client"
import type { Answers, FormDefinition } from "@/lib/form-logic"
import { answersToActionInput } from "@/lib/request-answers"
import { formatPrice } from "@/lib/status"
import type { PricingCatalog, PricingSelection } from "@/lib/pricing"
import { useHydrated } from "@/lib/use-hydrated"
import { RequestWizard, type WizardPosition } from "./request-wizard"

/** Réponses conservées dans le navigateur au plus 30 jours. */
const STORAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000
const STORAGE_VERSION = 1

type StoredState = {
  v: number
  savedAt: number
  answers: Answers
  position: WizardPosition
  /** Formule et options choisies (lot D) ; absentes des états enregistrés avant. */
  selection?: PricingSelection | null
}

function isSelection(value: unknown): value is PricingSelection {
  if (typeof value !== "object" || value === null) return false
  const v = value as Record<string, unknown>
  return typeof v.offerKey === "string" && Array.isArray(v.optionKeys) && v.optionKeys.every((k) => typeof k === "string")
}

export function guestStorageKey(documentTypeId: string) {
  return `ldb:questionnaire:${documentTypeId}`
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every((v) => typeof v === "string")
}

/** État enregistré, ignoré s'il est expiré ou mal formé (rien n'est cru : le serveur revalide tout). */
function readStoredState(key: string): StoredState | null {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredState>
    const answers = parsed.answers
    const groupsOk =
      answers &&
      typeof answers.groups === "object" &&
      answers.groups !== null &&
      Object.values(answers.groups).every((items) => Array.isArray(items) && items.every(isStringRecord))
    if (
      parsed.v !== STORAGE_VERSION ||
      typeof parsed.savedAt !== "number" ||
      Date.now() - parsed.savedAt > STORAGE_TTL_MS ||
      !answers ||
      !isStringRecord(answers.values) ||
      !groupsOk
    ) {
      window.localStorage.removeItem(key)
      return null
    }
    const position =
      parsed.position === "summary" || parsed.position === "offer" || typeof parsed.position === "number" ? parsed.position : null
    const selection = isSelection(parsed.selection) ? parsed.selection : null
    return { v: STORAGE_VERSION, savedAt: parsed.savedAt, answers, position, selection }
  } catch {
    return null
  }
}

export type GuestRequestFlowProps = {
  /** UUID public de la démarche. */
  documentTypeId: string
  slug: string
  /** Formules et options de la démarche (lot D). */
  pricing: PricingCatalog
  definition: FormDefinition
  /** Réponses suggérées (ex. forme juridique venant du quiz), prioritaires sur l'état enregistré. */
  prefill?: Record<string, string>
  /** Session client ouverte : la demande peut être créée directement. */
  signedIn: boolean
}

/**
 * Parcours sans compte (lot C) : le questionnaire (phase `questionnaire`, sans pièce jointe)
 * se remplit sans être connecté ; l'état est conservé dans le navigateur. Au récapitulatif,
 * le visiteur crée son compte ou se connecte sans quitter le parcours, puis la demande est
 * créée côté serveur avec revalidation complète, avant le paiement et le dépôt des pièces.
 */
export function GuestRequestFlow(props: GuestRequestFlowProps) {
  const hydrated = useHydrated()
  // L'état du navigateur n'est lu qu'après l'hydratation (pas de différence de rendu serveur / client).
  if (!hydrated) {
    return <p className="text-sm text-muted-foreground">Chargement du questionnaire…</p>
  }
  return <GuestRequestFlowInner {...props} />
}

function GuestRequestFlowInner({ documentTypeId, slug, pricing, definition, prefill = {}, signedIn }: GuestRequestFlowProps) {
  const router = useRouter()
  const storageKey = guestStorageKey(documentTypeId)
  const authRef = useRef<HTMLDivElement>(null)
  const [initial] = useState(() => readStoredState(storageKey))
  const [authOpen, setAuthOpen] = useState(false)

  const initialAnswers: Answers = {
    values: { ...(initial?.answers.values ?? {}), ...prefill },
    groups: initial?.answers.groups ?? {},
  }

  const persist = useCallback(
    ({ answers, position, selection }: { answers: Answers; position: WizardPosition; selection: PricingSelection | null }) => {
      try {
        const state: StoredState = { v: STORAGE_VERSION, savedAt: Date.now(), answers, position, selection }
        window.localStorage.setItem(storageKey, JSON.stringify(state))
      } catch {
        // Stockage plein ou désactivé (navigation privée) : le parcours continue sans reprise.
      }
    },
    [storageKey]
  )

  async function createAndPay(answers: Answers, stepId: number | null, selection: PricingSelection | null) {
    const result = await createRequest({
      documentTypeId,
      companyId: null,
      ...answersToActionInput(definition, answers),
      ...(selection ? { offer: selection.offerKey, options: selection.optionKeys } : {}),
      stepId,
      submit: true,
    })
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    // La demande existe côté serveur : l'état local n'a plus lieu d'être.
    window.localStorage.removeItem(storageKey)
    const { id, status, paymentUrl, paymentError } = result.data
    if (paymentUrl) {
      toast.success("Redirection vers le paiement…")
      window.location.assign(paymentUrl)
      return
    }
    if (paymentError) toast.error(`Demande enregistrée, mais le paiement n'a pas pu démarrer : ${paymentError}`)
    router.push(status === "awaiting_documents" ? `/dashboard/demandes/${id}/pieces` : `/dashboard/demandes/${id}`)
  }

  async function onSummarySubmit(answers: Answers, stepId: number | null, selection: PricingSelection | null) {
    if (signedIn) {
      await createAndPay(answers, stepId, selection)
      return
    }
    setAuthOpen(true)
    // Laisser le panneau s'afficher avant de le faire défiler.
    requestAnimationFrame(() => authRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const submitLabel = (total: number) =>
    signedIn ? (total > 0 ? `Valider et payer ${formatPrice(total)}` : "Valider ma demande") : "Continuer : créer mon compte"

  return (
    <div className="flex flex-col gap-8">
      <RequestWizard
        userId=""
        documentTypeId={documentTypeId}
        definition={definition}
        initialAnswers={initialAnswers}
        initialStepId={typeof initial?.position === "number" ? initial.position : null}
        startAtSummary={initial?.position === "summary"}
        pricing={pricing}
        initialSelection={initial?.selection}
        phase="questionnaire"
        autosave={false}
        onStateChange={persist}
        submitOverride={{ label: submitLabel, onSubmit: onSummarySubmit }}
      />
      {!signedIn && authOpen && (
        <div ref={authRef} className="scroll-mt-24">
          <GuestAuthPanel callbackPath={`/services/${slug}/commencer`} onSignedIn={() => router.refresh()} />
        </div>
      )}
    </div>
  )
}

/** Création de compte ou connexion sans quitter le parcours. */
function GuestAuthPanel({ callbackPath, onSignedIn }: { callbackPath: string; onSignedIn: () => void }) {
  const router = useRouter()
  const hydrated = useHydrated()
  const [tab, setTab] = useState<"sign-up" | "sign-in">("sign-up")
  const [loading, setLoading] = useState(false)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [verificationSent, setVerificationSent] = useState(false)

  async function onSignUp(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const { error } = await authClient.signUp.email({ email, password, name, callbackURL: callbackPath })
      if (error) throw new Error(authErrorMessage(error, "Inscription impossible"))
      // Vérification d'e-mail obligatoire : la session s'ouvre au clic sur le lien, qui ramène ici.
      setVerificationSent(true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Une erreur est survenue")
    } finally {
      setLoading(false)
    }
  }

  async function onSignIn(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const { data, error } = await authClient.signIn.email({ email, password, callbackURL: callbackPath })
      if (error) throw new Error(authErrorMessage(error, "Connexion impossible"))
      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
        // Vérification en deux étapes : page de connexion dédiée, retour ici ensuite.
        router.push(`/sign-in?next=${encodeURIComponent(callbackPath)}`)
        return
      }
      toast.success("Connecté : vous pouvez valider votre demande")
      onSignedIn()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Une erreur est survenue")
    } finally {
      setLoading(false)
    }
  }

  if (verificationSent) {
    return (
      <div className="rounded-lg border border-primary/30 bg-primary/5 p-6 text-center" role="status">
        <MailCheck className="mx-auto h-9 w-9 text-primary" aria-hidden="true" />
        <h3 className="mt-3 font-serif text-lg font-semibold">Confirmez votre adresse e-mail</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Nous avons envoyé un lien à <strong className="text-foreground">{email}</strong>. Ouvrez-le{" "}
          <strong className="text-foreground">sur cet appareil et dans ce navigateur</strong> : vos réponses y sont
          conservées et vous reviendrez ici pour valider votre demande.
        </p>
      </div>
    )
  }

  const disabled = loading || !hydrated
  return (
    <div className="rounded-lg border p-6">
      <div className="flex items-start gap-3">
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h3 className="font-serif text-lg font-semibold">Votre espace sécurisé</h3>
          <p className="text-sm text-muted-foreground">
            Un compte est nécessaire pour suivre votre démarche, échanger avec nos juristes et recevoir vos documents.
            Vos réponses sont conservées.
          </p>
        </div>
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v as "sign-up" | "sign-in")} className="mt-5">
        <TabsList>
          <TabsTrigger value="sign-up">Créer un compte</TabsTrigger>
          <TabsTrigger value="sign-in">J&apos;ai déjà un compte</TabsTrigger>
        </TabsList>
        <TabsContent value="sign-up">
          <form onSubmit={onSignUp} className="mt-4 flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="guest-name">Nom complet</Label>
              <Input id="guest-name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="guest-email">Adresse e-mail</Label>
              <Input id="guest-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="guest-password">Mot de passe</Label>
              <Input
                id="guest-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={10}
                maxLength={128}
                autoComplete="new-password"
              />
              <p className="text-xs text-muted-foreground">Au moins 10 caractères.</p>
            </div>
            <Button type="submit" disabled={disabled} className="w-fit">
              {loading ? "Veuillez patienter…" : "Créer mon compte"}
            </Button>
          </form>
        </TabsContent>
        <TabsContent value="sign-in">
          <form onSubmit={onSignIn} className="mt-4 flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="guest-signin-email">Adresse e-mail</Label>
              <Input
                id="guest-signin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="guest-signin-password">Mot de passe</Label>
              <Input
                id="guest-signin-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                maxLength={128}
                autoComplete="current-password"
              />
            </div>
            <Button type="submit" disabled={disabled} className="w-fit">
              {loading ? "Connexion…" : "Se connecter"}
            </Button>
          </form>
        </TabsContent>
      </Tabs>
    </div>
  )
}
