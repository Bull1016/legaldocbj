"use client"

import { CheckCircle2, Loader2, Paperclip } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { formatMultiValue, parseMultiValue, type FormFieldDef } from "@/lib/form-logic"
import { TEXTAREA_MAX, TEXT_MAX } from "@/lib/request-schema"

export const ACCEPTED_UPLOAD_TYPES = ["application/pdf", "image/jpeg", "image/png"]

type Props = {
  field: FormFieldDef
  /** Identifiant DOM unique (un champ de bloc apparaît une fois par élément). */
  inputId: string
  value: string
  onChange: (value: string) => void
  error?: string
  disabled?: boolean
  /** Pièce jointe : nom affiché, téléversement en cours, choix d'un fichier. */
  fileName?: string | null
  uploading?: boolean
  onFile?: (file: File | undefined) => void
}

function RequiredMark({ required }: { required: boolean }) {
  return required ? (
    <span className="ml-1 text-destructive" aria-hidden="true">
      *
    </span>
  ) : null
}

export function FieldInput({ field, inputId, value, onChange, error, disabled, fileName, uploading, onFile }: Props) {
  const errorId = `${inputId}-error`
  const helpId = `${inputId}-help`
  const describedBy = [field.helpText ? helpId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined
  const invalid = error ? true : undefined
  const options = field.options ?? []

  const footer = (
    <>
      {field.helpText && (
        <p id={helpId} className="text-xs text-muted-foreground">
          {field.helpText}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs font-medium text-destructive" role="alert">
          {error}
        </p>
      )}
    </>
  )

  if (field.type === "checkbox") {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-start gap-2.5">
          <Checkbox
            id={inputId}
            checked={value === "true"}
            onCheckedChange={(checked) => onChange(checked ? "true" : "")}
            disabled={disabled}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className="mt-0.5"
          />
          <Label htmlFor={inputId} className="font-normal leading-snug">
            {field.label}
            <RequiredMark required={field.required} />
          </Label>
        </div>
        {footer}
      </div>
    )
  }

  if (field.type === "radio" || field.type === "multiselect") {
    const selected = field.type === "multiselect" ? parseMultiValue(value) : []
    const toggle = (opt: string, checked: boolean) => {
      const next = checked ? [...selected, opt] : selected.filter((v) => v !== opt)
      // Ordre des options, pour une valeur stable.
      onChange(next.length > 0 ? formatMultiValue(options.filter((o) => next.includes(o))) : "")
    }
    return (
      <fieldset className="flex flex-col gap-2" aria-describedby={describedBy} aria-invalid={invalid}>
        <legend className="mb-1 text-sm font-medium">
          {field.label}
          <RequiredMark required={field.required} />
        </legend>
        {field.type === "radio" ? (
          <RadioGroup value={value} onValueChange={onChange} className="flex flex-col gap-2">
            {options.map((opt, i) => (
              <div key={opt} className="flex items-center gap-2.5">
                <RadioGroupItem value={opt} id={`${inputId}-${i}`} />
                <Label htmlFor={`${inputId}-${i}`} className="font-normal">
                  {opt}
                </Label>
              </div>
            ))}
          </RadioGroup>
        ) : (
          <div className="flex flex-col gap-2">
            {options.map((opt, i) => (
              <div key={opt} className="flex items-center gap-2.5">
                <Checkbox
                  id={`${inputId}-${i}`}
                  checked={selected.includes(opt)}
                  onCheckedChange={(checked) => toggle(opt, checked)}
                  disabled={disabled}
                />
                <Label htmlFor={`${inputId}-${i}`} className="font-normal">
                  {opt}
                </Label>
              </div>
            ))}
          </div>
        )}
        {footer}
      </fieldset>
    )
  }

  let control: React.ReactNode
  if (field.type === "textarea") {
    control = (
      <Textarea
        id={inputId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={field.placeholder ?? undefined}
        maxLength={TEXTAREA_MAX}
        rows={4}
        aria-invalid={invalid}
        aria-describedby={describedBy}
      />
    )
  } else if (field.type === "select") {
    control = (
      <Select items={options.map((o) => ({ value: o, label: o }))} value={value || null} onValueChange={(v) => onChange(v ?? "")}>
        <SelectTrigger id={inputId} className="w-full" aria-invalid={invalid} aria-describedby={describedBy}>
          <SelectValue placeholder={field.placeholder ?? "Sélectionnez…"} />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => (
            <SelectItem key={opt} value={opt}>
              {opt}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  } else if (field.type === "file") {
    control = (
      <div className="flex items-center gap-3">
        <label
          className={`inline-flex cursor-pointer items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm hover:bg-accent ${
            error ? "border-destructive" : "border-input"
          }`}
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : value ? (
            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          ) : (
            <Paperclip className="h-4 w-4" aria-hidden="true" />
          )}
          {value ? (fileName ?? "Fichier joint") : "Choisir un fichier"}
          <input
            id={inputId}
            type="file"
            accept={ACCEPTED_UPLOAD_TYPES.join(",")}
            disabled={uploading || disabled}
            className="sr-only"
            aria-describedby={describedBy}
            onChange={(e) => {
              onFile?.(e.target.files?.[0])
              e.target.value = ""
            }}
          />
        </label>
      </div>
    )
  } else {
    const typeProps: React.ComponentProps<typeof Input> =
      field.type === "email"
        ? { type: "email", autoComplete: "email", inputMode: "email" }
        : field.type === "phone"
          ? { type: "tel", autoComplete: "tel", inputMode: "tel" }
          : field.type === "date"
            ? { type: "date" }
            : field.type === "number"
              ? { type: "text", inputMode: "decimal" }
              : field.type === "amount"
                ? { type: "text", inputMode: "numeric" }
                : { type: "text", maxLength: TEXT_MAX }
    const placeholder =
      field.placeholder ?? (field.type === "phone" ? "+229 01 97 00 00 00" : field.type === "amount" ? "Ex. 1 000 000" : undefined)
    control = (
      <div className="relative">
        <Input
          id={inputId}
          {...typeProps}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className={field.type === "amount" ? "pr-14" : undefined}
        />
        {field.type === "amount" && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
            FCFA
          </span>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={inputId}>
        {field.label}
        <RequiredMark required={field.required} />
      </Label>
      {control}
      {footer}
    </div>
  )
}
