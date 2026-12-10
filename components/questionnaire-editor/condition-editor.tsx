"use client"

import { Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  CONDITION_OPERATOR_LABELS,
  isConditionRule,
  type ConditionOperator,
  type ConditionRule,
  type VisibleIf,
} from "@/lib/form-logic"
import { fieldTypeHasOptions, type FieldType } from "@/lib/status"

/** Champ pouvant piloter une condition (placé avant, hors pièce jointe). */
export type ConditionSource = { key: string; label: string; type: FieldType; options: string[] }

type Mode = "all" | "any"

/** Condition « à plat » éditable ; null si la condition stockée est imbriquée. */
function toFlat(cond: VisibleIf | null): { mode: Mode; rules: ConditionRule[] } | null {
  if (!cond) return { mode: "all", rules: [] }
  if (isConditionRule(cond)) return { mode: "all", rules: [cond] }
  const list = "all" in cond ? cond.all : cond.any
  if (!list.every(isConditionRule)) return null
  return { mode: "all" in cond ? "all" : "any", rules: list as ConditionRule[] }
}

function fromFlat(mode: Mode, rules: ConditionRule[]): VisibleIf | null {
  if (rules.length === 0) return null
  if (rules.length === 1) return rules[0]
  return mode === "all" ? { all: rules } : { any: rules }
}

function operatorsFor(type: FieldType): ConditionOperator[] {
  if (type === "number" || type === "amount" || type === "date") return ["equals", "notEquals", "gte", "lte", "filled"]
  if (type === "checkbox") return ["equals"]
  if (fieldTypeHasOptions(type)) return ["equals", "notEquals", "in", "filled"]
  return ["equals", "notEquals", "filled"]
}

function defaultRule(source: ConditionSource): ConditionRule {
  if (source.type === "checkbox") return { fieldKey: source.key, operator: "equals", value: "true" }
  if (fieldTypeHasOptions(source.type)) return { fieldKey: source.key, operator: "equals", value: source.options[0] ?? "" }
  return { fieldKey: source.key, operator: "filled" }
}

export function ConditionEditor({
  idPrefix,
  value,
  sources,
  onChange,
  subject,
}: {
  idPrefix: string
  value: VisibleIf | null
  /** Champs placés avant l'élément édité. */
  sources: ConditionSource[]
  onChange: (value: VisibleIf | null) => void
  /** « ce champ » / « ce bloc ». */
  subject: string
}) {
  const flat = toFlat(value)
  const enabled = value !== null

  if (!flat) {
    return (
      <div className="flex flex-col gap-2 rounded-md border border-dashed p-3 text-sm">
        <p className="text-muted-foreground">Condition imbriquée conservée telle quelle (non modifiable ici).</p>
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => onChange(null)}>
          Supprimer la condition
        </Button>
      </div>
    )
  }

  const update = (rules: ConditionRule[], mode: Mode = flat.mode) => onChange(fromFlat(mode, rules))
  const sourceItems = sources.map((s) => ({ value: s.key, label: s.label }))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Switch
          id={`${idPrefix}-cond`}
          checked={enabled}
          disabled={!enabled && sources.length === 0}
          onCheckedChange={(checked) => onChange(checked && sources[0] ? defaultRule(sources[0]) : null)}
        />
        <Label htmlFor={`${idPrefix}-cond`} className="cursor-pointer text-sm font-medium">
          Afficher {subject} seulement sous condition
        </Label>
      </div>
      {!enabled && sources.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Une condition porte sur un champ placé avant (hors pièce jointe) : aucun n&apos;est disponible ici.
        </p>
      )}

      {enabled && (
        <div className="flex flex-col gap-3 rounded-md border bg-muted/30 p-3">
          {flat.rules.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Afficher si</span>
              <Select
                items={[
                  { value: "all", label: "toutes les conditions" },
                  { value: "any", label: "au moins une condition" },
                ]}
                value={flat.mode}
                onValueChange={(v) => v && update(flat.rules, v as Mode)}
              >
                <SelectTrigger className="h-8 w-56" aria-label="Combinaison des conditions">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">toutes les conditions</SelectItem>
                  <SelectItem value="any">au moins une condition</SelectItem>
                </SelectContent>
              </Select>
              <span>sont remplies :</span>
            </div>
          )}

          {flat.rules.map((rule, index) => {
            const source = sources.find((s) => s.key === rule.fieldKey)
            const ops = source ? operatorsFor(source.type) : (["equals"] as ConditionOperator[])
            const setRule = (patch: Partial<ConditionRule>) => {
              const next = [...flat.rules]
              next[index] = { ...rule, ...patch }
              if (next[index].operator === "filled") delete next[index].value
              update(next)
            }
            const ruleId = `${idPrefix}-rule-${index}`
            return (
              <div key={index} className="flex flex-col gap-2 rounded-md border bg-background p-3 sm:flex-row sm:flex-wrap sm:items-center">
                <span className="text-sm text-muted-foreground">{flat.rules.length > 1 ? `Condition ${index + 1} :` : "Afficher si"}</span>
                <Select
                  items={sourceItems}
                  value={source ? rule.fieldKey : null}
                  onValueChange={(key) => {
                    const next = sources.find((s) => s.key === key)
                    if (next) {
                      const copy = [...flat.rules]
                      copy[index] = defaultRule(next)
                      update(copy)
                    }
                  }}
                >
                  <SelectTrigger className="h-8 w-full sm:w-56" aria-label={`Champ de la condition ${index + 1}`}>
                    <SelectValue placeholder={source ? undefined : `Champ introuvable (${rule.fieldKey})`} />
                  </SelectTrigger>
                  <SelectContent>
                    {sources.map((s) => (
                      <SelectItem key={s.key} value={s.key}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {source?.type !== "checkbox" && (
                  <Select
                    items={ops.map((op) => ({ value: op, label: CONDITION_OPERATOR_LABELS[op] }))}
                    value={rule.operator}
                    onValueChange={(op) => {
                      if (!op) return
                      const operator = op as ConditionOperator
                      const opts = source?.options ?? []
                      const value =
                        operator === "filled"
                          ? undefined
                          : operator === "in"
                            ? opts.slice(0, 1)
                            : Array.isArray(rule.value)
                              ? (rule.value[0] ?? "")
                              : rule.value
                      setRule({ operator, value })
                    }}
                  >
                    <SelectTrigger className="h-8 w-full sm:w-52" aria-label={`Opérateur de la condition ${index + 1}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ops.map((op) => (
                        <SelectItem key={op} value={op}>
                          {CONDITION_OPERATOR_LABELS[op]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {source && rule.operator !== "filled" && (
                  <RuleValue id={ruleId} source={source} rule={rule} onChange={(value) => setRule({ value })} />
                )}

                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="sm:ml-auto"
                  aria-label={`Retirer la condition ${index + 1}`}
                  onClick={() => update(flat.rules.filter((_, i) => i !== index))}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            )
          })}

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit gap-1.5"
            disabled={sources.length === 0 || flat.rules.length >= 10}
            onClick={() => update([...flat.rules, defaultRule(sources[0])])}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Ajouter une condition
          </Button>
        </div>
      )}
    </div>
  )
}

function RuleValue({
  id,
  source,
  rule,
  onChange,
}: {
  id: string
  source: ConditionSource
  rule: ConditionRule
  onChange: (value: string | number | string[]) => void
}) {
  if (source.type === "checkbox") {
    return (
      <Select
        items={[
          { value: "true", label: "est coché" },
          { value: "false", label: "n'est pas coché" },
        ]}
        value={rule.value === "false" ? "false" : "true"}
        onValueChange={(v) => v && onChange(v)}
      >
        <SelectTrigger className="h-8 w-full sm:w-44" aria-label="État de la case">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="true">est coché</SelectItem>
          <SelectItem value="false">n&apos;est pas coché</SelectItem>
        </SelectContent>
      </Select>
    )
  }

  if (fieldTypeHasOptions(source.type)) {
    if (rule.operator === "in") {
      const selected = Array.isArray(rule.value) ? rule.value : []
      return (
        <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Valeurs acceptées">
          {source.options.map((opt, i) => (
            <div key={opt} className="flex items-center gap-1.5">
              <Checkbox
                id={`${id}-${i}`}
                checked={selected.includes(opt)}
                onCheckedChange={(checked) =>
                  onChange(source.options.filter((o) => (o === opt ? checked : selected.includes(o))))
                }
              />
              <Label htmlFor={`${id}-${i}`} className="text-sm font-normal">
                {opt}
              </Label>
            </div>
          ))}
        </div>
      )
    }
    return (
      <Select
        items={source.options.map((o) => ({ value: o, label: o }))}
        value={typeof rule.value === "string" && source.options.includes(rule.value) ? rule.value : null}
        onValueChange={(v) => v && onChange(v)}
      >
        <SelectTrigger className="h-8 w-full sm:w-52" aria-label="Valeur">
          <SelectValue placeholder="Choisir une valeur" />
        </SelectTrigger>
        <SelectContent>
          {source.options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }

  const numeric = source.type === "number" || source.type === "amount"
  return (
    <Input
      id={id}
      aria-label="Valeur"
      className="h-8 w-full sm:w-48"
      type={source.type === "date" ? "date" : "text"}
      inputMode={numeric ? "decimal" : undefined}
      value={rule.value === undefined || Array.isArray(rule.value) ? "" : String(rule.value)}
      onChange={(e) => {
        const raw = e.target.value
        const n = Number(raw.replace(/\s/g, "").replace(",", "."))
        onChange(numeric && raw.trim() !== "" && Number.isFinite(n) ? n : raw)
      }}
    />
  )
}
