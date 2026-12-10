"use client"

import { useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight, Check, CloudCheck, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { upload } from "@vercel/blob/client"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { createRequest, saveDraftStepAction, updateRequest } from "@/app/actions/requests"
import {
  buildLayout,
  canAddItem,
  canRemoveItem,
  resolveForm,
  visibleSteps,
  type Answers,
  type FormDefinition,
  type ResolvedStep,
} from "@/lib/form-logic"
import { answersToActionInput, withInitialGroupItems } from "@/lib/request-answers"
import { displayFieldValue, groupErrorKey, hasErrors, slotKey, validateAnswers } from "@/lib/request-schema"
import { formatPrice } from "@/lib/status"
import { useHydrated } from "@/lib/use-hydrated"
import { ACCEPTED_UPLOAD_TYPES, FieldInput } from "./field-input"

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const NO_COMPANY = "__none__"
/** Position de l'écran de récapitulatif (après la dernière étape). */
const SUMMARY = "__summary__"

export type RequestWizardProps = {
  userId: string
  /** UUID public de la démarche. */
  documentTypeId: string
  /** UUID public, présent en modification (brouillon ou « Infos requises »). */
  requestId?: string
  definition: FormDefinition
  initialAnswers?: Answers
  /** Nom d'origine des pièces déjà jointes, par URL. */
  initialFileNames?: Record<string, string | null>
  /** Étape où reprendre (brouillon). */
  initialStepId?: number | null
  /** Ouvrir directement le récapitulatif (ex. « Infos requises »). */
  startAtSummary?: boolean
  price?: number
  /** Faux si la demande est déjà payée (ex. « Infos requises »). */
  needsPayment?: boolean
  /** Sauvegarde automatique à chaque changement d'étape (brouillons seulement). */
  autosave?: boolean
  /** Entreprises du client, pour rattacher la demande (création uniquement). */
  companies?: { id: string; name: string }[]
  /** Aperçu du back-office : navigation et contrôles seulement, rien n'est enregistré. */
  preview?: boolean
}

export function RequestWizard({
  userId,
  documentTypeId,
  requestId,
  definition,
  initialAnswers = { values: {}, groups: {} },
  initialFileNames = {},
  initialStepId = null,
  startAtSummary = false,
  price = 0,
  needsPayment = price > 0,
  autosave: autosaveProp = true,
  companies = [],
  preview = false,
}: RequestWizardProps) {
  const autosave = autosaveProp && !preview
  const router = useRouter()
  const hydrated = useHydrated()
  const topRef = useRef<HTMLDivElement>(null)
  const layout = useMemo(() => buildLayout(definition), [definition])

  const [answers, setAnswers] = useState<Answers>(() => withInitialGroupItems(definition, initialAnswers))
  const [fileNames, setFileNames] = useState<Record<string, string | null>>(initialFileNames)
  const [uploading, setUploading] = useState<Set<string>>(() => new Set())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [draftId, setDraftId] = useState<string | null>(requestId ?? null)
  const [companyId, setCompanyId] = useState<string>(NO_COMPANY)
  const [busy, setBusy] = useState<false | "step" | "submit" | "draft">(false)
  const [savedAt, setSavedAt] = useState<Date | null>(null)

  const resolved = useMemo(() => resolveForm(definition, answers, layout), [definition, answers, layout])
  const steps = visibleSteps(resolved)

  const [position, setPosition] = useState<string>(() => {
    if (startAtSummary) return SUMMARY
    const first = visibleSteps(resolveForm(definition, withInitialGroupItems(definition, initialAnswers), layout))
    if (first.length === 0) return SUMMARY
    const resume = initialStepId !== null ? first.find((s) => s.step.id === initialStepId) : undefined
    return (resume ?? first[0]).key
  })

  const onSummary = position === SUMMARY || steps.length === 0
  const found = steps.findIndex((s) => s.key === position)
  // Étape devenue masquée : retour à la première.
  const currentIndex = onSummary ? steps.length : Math.max(0, found)
  const current: ResolvedStep | undefined = onSummary ? undefined : steps[currentIndex]
  const isEditing = Boolean(requestId)

  // -------------------------------------------------------------------------
  // Saisie
  // -------------------------------------------------------------------------

  function clearError(key: string) {
    setErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  function setValue(fieldKey: string, value: string) {
    setAnswers((prev) => ({ ...prev, values: { ...prev.values, [fieldKey]: value } }))
    clearError(fieldKey)
  }

  function setItemValue(groupKey: string, itemIndex: number, fieldKey: string, value: string) {
    setAnswers((prev) => {
      const items = [...(prev.groups[groupKey] ?? [])]
      items[itemIndex] = { ...items[itemIndex], [fieldKey]: value }
      return { ...prev, groups: { ...prev.groups, [groupKey]: items } }
    })
    clearError(slotKey(fieldKey, { key: groupKey, itemIndex }))
  }

  function addItem(groupKey: string) {
    setAnswers((prev) => ({ ...prev, groups: { ...prev.groups, [groupKey]: [...(prev.groups[groupKey] ?? []), {}] } }))
    clearError(groupErrorKey(groupKey))
  }

  function removeItem(groupKey: string, itemIndex: number) {
    setAnswers((prev) => ({
      ...prev,
      groups: { ...prev.groups, [groupKey]: (prev.groups[groupKey] ?? []).filter((_, i) => i !== itemIndex) },
    }))
    // Les rangs se décalent : les erreurs du bloc sont recalculées au prochain contrôle.
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(`${groupKey}.`))))
  }

  async function handleFile(slot: string, file: File | undefined, apply: (url: string) => void) {
    if (!file) return
    if (!ACCEPTED_UPLOAD_TYPES.includes(file.type)) {
      toast.error("Formats acceptés : PDF, JPEG ou PNG")
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Le fichier dépasse 10 Mo")
      return
    }
    setUploading((prev) => new Set(prev).add(slot))
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100)
      const blob = await upload(`requests/${userId}/${crypto.randomUUID()}-${safeName}`, file, {
        access: "private",
        handleUploadUrl: "/api/uploads",
        contentType: file.type,
      })
      setFileNames((prev) => ({ ...prev, [blob.url]: file.name }))
      apply(blob.url)
      toast.success(`"${file.name}" ajouté`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Échec du téléversement")
    } finally {
      setUploading((prev) => {
        const next = new Set(prev)
        next.delete(slot)
        return next
      })
    }
  }

  // -------------------------------------------------------------------------
  // Navigation et enregistrement
  // -------------------------------------------------------------------------

  function scrollToTop() {
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  function stepErrors(stepKey: string, mode: "draft" | "submit") {
    return validateAnswers(definition, answers, { mode, stepKey, layout }).errors
  }

  function stepIdOf(key: string): number | null {
    return steps.find((s) => s.key === key)?.step.id ?? null
  }

  /** Sauvegarde automatique du brouillon ; renvoie faux si elle a échoué. */
  async function autosaveDraft(nextKey: string): Promise<boolean> {
    if (!autosave) return true
    const lastStep = nextKey === SUMMARY ? steps[steps.length - 1]?.key : nextKey
    const result = await saveDraftStepAction({
      id: draftId,
      documentTypeId,
      companyId: companyId === NO_COMPANY ? null : companyId,
      ...answersToActionInput(definition, answers, fileNames),
      stepId: lastStep ? stepIdOf(lastStep) : null,
    })
    if (!result.ok) {
      toast.error(result.error)
      return false
    }
    if (!draftId) {
      setDraftId(result.data.id)
      // Un rechargement reprend le brouillon au lieu d'en créer un autre. Même route (les server
      // actions sont postées à l'URL courante) : la page redirige vers la modification.
      const url = new URL(window.location.href)
      url.searchParams.set("brouillon", result.data.id)
      window.history.replaceState(null, "", url)
    }
    setSavedAt(new Date())
    return true
  }

  async function move(nextKey: string, mode: "draft" | "submit") {
    if (!current) return
    const errs = stepErrors(current.key, mode)
    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      toast.error("Vérifiez les champs signalés")
      return
    }
    if (uploading.size > 0) {
      toast.error("Patientez jusqu'à la fin du téléversement")
      return
    }
    setBusy("step")
    const ok = await autosaveDraft(nextKey)
    setBusy(false)
    if (!ok) return
    setErrors({})
    setPosition(nextKey)
    scrollToTop()
  }

  const goNext = () => move(steps[currentIndex + 1]?.key ?? SUMMARY, "submit")
  const goBack = () => {
    if (onSummary) {
      const last = steps[steps.length - 1]
      if (last) setPosition(last.key)
      scrollToTop()
      return
    }
    const prev = steps[currentIndex - 1]
    if (prev) move(prev.key, "draft")
  }

  function goToStep(key: string) {
    setPosition(key)
    scrollToTop()
  }

  async function handleSubmit(submit: boolean) {
    if (uploading.size > 0) {
      toast.error("Patientez jusqu'à la fin du téléversement")
      return
    }
    const mode = submit ? "submit" : "draft"
    const full = validateAnswers(definition, answers, { mode, layout })
    if (hasErrors(full)) {
      setErrors(full.errors)
      // Aller à la première étape qui pose problème.
      const failing = steps.find((s) => Object.keys(stepErrors(s.key, mode)).length > 0)
      if (failing) setPosition(failing.key)
      toast.error(Object.values(full.errors)[0])
      scrollToTop()
      return
    }

    if (preview) {
      toast.success(submit ? "Aperçu : réponses valides, la demande serait soumise" : "Aperçu : rien n'est enregistré")
      return
    }

    setBusy(submit ? "submit" : "draft")
    try {
      const payload = {
        ...answersToActionInput(definition, answers, fileNames),
        stepId: current ? current.step.id : (steps[steps.length - 1]?.step.id ?? null),
        submit,
      }
      const result = draftId
        ? await updateRequest({ id: draftId, ...payload })
        : await createRequest({ documentTypeId, companyId: companyId === NO_COMPANY ? null : companyId, ...payload })
      if (!result.ok) {
        toast.error(result.error)
        setBusy(false)
        return
      }
      const { id, paymentUrl, paymentError } = result.data
      if (paymentUrl) {
        toast.success("Redirection vers le paiement…")
        // URL FedaPay absolue (ou page de simulation en local) : navigation complète.
        window.location.assign(paymentUrl)
        return
      }
      if (paymentError) {
        toast.error(`Demande enregistrée, mais le paiement n'a pas pu démarrer : ${paymentError}`)
      } else {
        toast.success(submit ? "Demande soumise" : isEditing ? "Modifications enregistrées" : "Brouillon enregistré")
      }
      router.push(`/dashboard/demandes/${id}`)
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Une erreur est survenue")
      setBusy(false)
    }
  }

  // -------------------------------------------------------------------------
  // Rendu
  // -------------------------------------------------------------------------

  const disabled = !hydrated || busy !== false
  const totalScreens = steps.length + 1
  const submitLabel = needsPayment && price > 0 ? `Soumettre et payer ${formatPrice(price)}` : "Soumettre ma demande"
  const draftLabel = isEditing && !autosave ? "Enregistrer les modifications" : "Enregistrer le brouillon"

  return (
    <div ref={topRef} className="flex scroll-mt-24 flex-col gap-6">
      {steps.length > 0 && (
        <nav aria-label="Étapes du questionnaire" className="flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {onSummary ? "Récapitulatif" : `Étape ${currentIndex + 1} sur ${steps.length}`}
            </span>
            {autosave && savedAt && (
              <span className="inline-flex items-center gap-1" aria-live="polite">
                <CloudCheck className="h-3.5 w-3.5" aria-hidden="true" /> Brouillon enregistré
              </span>
            )}
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={totalScreens}
            aria-valuenow={currentIndex + 1}
            aria-label="Progression"
          >
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((currentIndex + 1) / totalScreens) * 100}%` }} />
          </div>
          <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {[...steps.map((s) => ({ key: s.key, title: s.step.title })), { key: SUMMARY, title: "Récapitulatif" }].map((s, i) => (
              <li
                key={s.key}
                aria-current={i === currentIndex ? "step" : undefined}
                className={
                  i === currentIndex
                    ? "font-semibold text-foreground"
                    : i < currentIndex
                      ? "text-muted-foreground"
                      : "text-muted-foreground/70"
                }
              >
                {i < currentIndex && <Check className="mr-1 inline h-3 w-3" aria-hidden="true" />}
                {s.title}
              </li>
            ))}
          </ol>
        </nav>
      )}

      {current ? (
        <section className="flex flex-col gap-5" aria-labelledby="wizard-step-title">
          <div>
            <h3 id="wizard-step-title" className="font-serif text-xl font-semibold">
              {current.step.title}
            </h3>
            {current.step.description && <p className="mt-1 text-sm text-muted-foreground">{current.step.description}</p>}
          </div>

          {currentIndex === 0 && !isEditing && companies.length > 0 && (
            <CompanySelect companies={companies} value={companyId} onChange={setCompanyId} />
          )}

          {current.resolved.map((item) => {
            if (!item.visible) return null
            if (item.kind === "field") {
              const { field } = item
              const value = answers.values[field.key] ?? ""
              return (
                <FieldInput
                  key={field.id}
                  field={field}
                  inputId={`field-${field.id}`}
                  value={value}
                  onChange={(v) => setValue(field.key, v)}
                  error={errors[field.key]}
                  disabled={!hydrated || preview}
                  fileName={value ? fileNames[value] : null}
                  uploading={uploading.has(field.key)}
                  onFile={(file) => handleFile(field.key, file, (url) => setValue(field.key, url))}
                />
              )
            }

            const { group } = item
            const items = answers.groups[group.key] ?? []
            const groupError = errors[groupErrorKey(group.key)]
            return (
              <fieldset key={`g${group.id}`} className="flex flex-col gap-4" aria-describedby={groupError ? `group-${group.id}-error` : undefined}>
                <legend className="text-base font-semibold">{group.label}</legend>
                {items.map((itemValues, itemIndex) => (
                  <div key={itemIndex} className="flex flex-col gap-4 rounded-lg border bg-muted/30 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold">
                        {group.itemLabel} {itemIndex + 1}
                      </span>
                      {canRemoveItem(group, items.length) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => removeItem(group.key, itemIndex)}
                          disabled={disabled}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Retirer
                          <span className="sr-only">
                            {" "}
                            {group.itemLabel} {itemIndex + 1}
                          </span>
                        </Button>
                      )}
                    </div>
                    {item.fields.map((field) => {
                      if (!item.visibleFieldKeys[itemIndex]?.has(field.key)) return null
                      const key = slotKey(field.key, { key: group.key, itemIndex })
                      const value = itemValues[field.key] ?? ""
                      return (
                        <FieldInput
                          key={field.id}
                          field={field}
                          inputId={`field-${field.id}-${itemIndex}`}
                          value={value}
                          onChange={(v) => setItemValue(group.key, itemIndex, field.key, v)}
                          error={errors[key]}
                          disabled={!hydrated || preview}
                          fileName={value ? fileNames[value] : null}
                          uploading={uploading.has(key)}
                          onFile={(file) => handleFile(key, file, (url) => setItemValue(group.key, itemIndex, field.key, url))}
                        />
                      )
                    })}
                  </div>
                ))}
                {groupError && (
                  <p id={`group-${group.id}-error`} className="text-xs font-medium text-destructive" role="alert">
                    {groupError}
                  </p>
                )}
                {canAddItem(group, items.length) && (
                  <Button type="button" variant="outline" className="w-fit gap-1.5" onClick={() => addItem(group.key)} disabled={disabled}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Ajouter : {group.itemLabel} {items.length + 1}
                  </Button>
                )}
              </fieldset>
            )
          })}
        </section>
      ) : (
        <Summary
          steps={steps}
          answers={answers}
          fileNames={fileNames}
          errors={errors}
          onEdit={goToStep}
          disabled={disabled}
          companySelect={
            !isEditing && companies.length > 0 && steps.length === 0 ? (
              <CompanySelect companies={companies} value={companyId} onChange={setCompanyId} />
            ) : null
          }
        />
      )}

      <div className="flex flex-wrap items-center gap-3 border-t pt-5">
        {(currentIndex > 0 || (onSummary && steps.length > 0)) && (
          <Button type="button" variant="ghost" className="gap-1.5" onClick={goBack} disabled={disabled}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Précédent
          </Button>
        )}
        {onSummary ? (
          <Button type="button" onClick={() => handleSubmit(true)} disabled={disabled}>
            {busy === "submit" ? "Envoi…" : submitLabel}
          </Button>
        ) : (
          <Button type="button" className="gap-1.5" onClick={goNext} disabled={disabled}>
            {busy === "step" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Suivant <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
        <Button type="button" variant="outline" onClick={() => handleSubmit(false)} disabled={disabled}>
          {busy === "draft" ? "Enregistrement…" : draftLabel}
        </Button>
      </div>
    </div>
  )
}

function CompanySelect({
  companies,
  value,
  onChange,
}: {
  companies: { id: string; name: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="request-company">Entreprise concernée (facultatif)</Label>
      <Select
        items={[{ value: NO_COMPANY, label: "Aucune" }, ...companies.map((c) => ({ value: c.id, label: c.name }))]}
        value={value}
        onValueChange={(v) => v && onChange(v)}
      >
        <SelectTrigger id="request-company" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_COMPANY}>Aucune</SelectItem>
          {companies.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function Summary({
  steps,
  answers,
  fileNames,
  errors,
  onEdit,
  disabled,
  companySelect,
}: {
  steps: ResolvedStep[]
  answers: Answers
  fileNames: Record<string, string | null>
  errors: Record<string, string>
  onEdit: (key: string) => void
  disabled: boolean
  companySelect: React.ReactNode
}) {
  const show = (type: string, value: string | undefined) =>
    value ? (type === "file" ? (fileNames[value] ?? "Fichier joint") : displayFieldValue({ type: type as never }, value)) : "—"

  return (
    <section className="flex flex-col gap-5" aria-labelledby="wizard-summary-title">
      <div>
        <h3 id="wizard-summary-title" className="font-serif text-xl font-semibold">
          Récapitulatif
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {steps.length === 0
            ? "Aucun champ à remplir pour cette démarche. Vous pouvez soumettre directement."
            : "Vérifiez vos réponses avant de soumettre. Vous pouvez encore modifier chaque étape."}
        </p>
      </div>
      {companySelect}
      {steps.map((step) => (
        <div key={step.key} className="rounded-lg border p-4">
          <div className="flex items-center justify-between gap-3">
            <h4 className="font-semibold">{step.step.title}</h4>
            <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={() => onEdit(step.key)} disabled={disabled}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Modifier
              <span className="sr-only"> l&apos;étape {step.step.title}</span>
            </Button>
          </div>
          <dl className="mt-3 flex flex-col gap-3 text-sm">
            {step.resolved.map((item) => {
              if (!item.visible) return null
              if (item.kind === "field") {
                const error = errors[item.field.key]
                return (
                  <div key={item.field.id} className="grid gap-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
                    <dt className="text-muted-foreground">{item.field.label}</dt>
                    <dd className="whitespace-pre-wrap break-words">
                      {show(item.field.type, answers.values[item.field.key])}
                      {error && <span className="block text-xs text-destructive">{error}</span>}
                    </dd>
                  </div>
                )
              }
              const items = answers.groups[item.group.key] ?? []
              return (
                <div key={`g${item.group.id}`} className="flex flex-col gap-2">
                  <dt className="font-medium">{item.group.label}</dt>
                  <dd className="flex flex-col gap-2">
                    {items.map((itemValues, itemIndex) => (
                      <div key={itemIndex} className="rounded-md bg-muted/40 p-3">
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {item.group.itemLabel} {itemIndex + 1}
                        </p>
                        <dl className="flex flex-col gap-1.5">
                          {item.fields.map((field) =>
                            item.visibleFieldKeys[itemIndex]?.has(field.key) ? (
                              <div key={field.id} className="grid gap-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
                                <dt className="text-muted-foreground">{field.label}</dt>
                                <dd className="whitespace-pre-wrap break-words">{show(field.type, itemValues[field.key])}</dd>
                              </div>
                            ) : null
                          )}
                        </dl>
                      </div>
                    ))}
                  </dd>
                </div>
              )
            })}
          </dl>
        </div>
      ))}
    </section>
  )
}
