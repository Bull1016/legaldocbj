"use client"

import { useRef } from "react"
import { Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { TemplateField } from "@/lib/db/schema"

/** Ligne éditable : `uid` sert de clé React stable (la clé du champ peut changer ou être vide). */
export type FieldRow = { uid: string; key: string; label: string; placeholder: string }

export const TEMPLATE_FIELDS_MAX = 30
const KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{0,40}$/

let uidCounter = 0
function newUid() {
  uidCounter += 1
  return `f${uidCounter}`
}

export function toFieldRows(fields: TemplateField[]): FieldRow[] {
  return fields.map((f) => ({ uid: newUid(), key: f.key, label: f.label, placeholder: f.placeholder ?? "" }))
}

function isBlank(row: FieldRow) {
  return !row.key.trim() && !row.label.trim() && !row.placeholder.trim()
}

/** Erreur de la clé d'une ligne, ou null. Les lignes entièrement vides sont ignorées. */
export function fieldKeyError(row: FieldRow, rows: FieldRow[]): string | null {
  if (isBlank(row)) return null
  const key = row.key.trim()
  if (!key) return "La clé est obligatoire"
  if (!KEY_PATTERN.test(key)) return "Lettres, chiffres et _ ; commence par une lettre"
  if (key === "date") return "« date » est réservé (date du jour)"
  if (rows.some((r) => r !== row && r.key.trim() === key)) return "Clé déjà utilisée"
  return null
}

/** Champs à envoyer : lignes vides retirées, libellé = clé s'il est vide. */
export function toTemplateFields(rows: FieldRow[]): TemplateField[] {
  return rows
    .filter((r) => !isBlank(r))
    .map((r) => {
      const key = r.key.trim()
      const placeholder = r.placeholder.trim()
      return { key, label: r.label.trim() || key, ...(placeholder ? { placeholder } : {}) }
    })
}

export function TemplateFieldsTable({
  rows,
  onChange,
  showErrors,
}: {
  rows: FieldRow[]
  onChange: (rows: FieldRow[]) => void
  /** Affiche les erreurs de toutes les lignes (après une tentative d'enregistrement). */
  showErrors: boolean
}) {
  // Ligne ajoutée dont la case « Clé » doit prendre le focus dès son montage.
  const pendingFocus = useRef<string | null>(null)

  function update(uid: string, patch: Partial<FieldRow>) {
    onChange(rows.map((r) => (r.uid === uid ? { ...r, ...patch } : r)))
  }

  function addRow() {
    const uid = newUid()
    onChange([...rows, { uid, key: "", label: "", placeholder: "" }])
    pendingFocus.current = uid
  }

  function removeRow(uid: string) {
    onChange(rows.filter((r) => r.uid !== uid))
  }

  const full = rows.length >= TEMPLATE_FIELDS_MAX

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[28%]">Clé</TableHead>
              <TableHead className="w-[34%]">Libellé</TableHead>
              <TableHead>Exemple</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Supprimer</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">
                  Aucun champ. Cliquez sur « Ajouter un champ ».
                </TableCell>
              </TableRow>
            )}
            {rows.map((row, index) => {
              const error = fieldKeyError(row, rows)
              // Une clé en cours de saisie n'est signalée qu'une fois non vide, ou après une tentative d'envoi.
              const visibleError = error && (showErrors || row.key.trim()) ? error : null
              const errorId = `tpl-field-${row.uid}-error`
              const n = index + 1
              return (
                <TableRow key={row.uid} className="align-top hover:bg-transparent">
                  <TableCell>
                    <Input
                      ref={(el) => {
                        if (el && pendingFocus.current === row.uid) {
                          pendingFocus.current = null
                          el.focus()
                        }
                      }}
                      aria-label={`Clé du champ ${n}`}
                      aria-invalid={visibleError ? true : undefined}
                      aria-describedby={visibleError ? errorId : undefined}
                      value={row.key}
                      onChange={(e) => update(row.uid, { key: e.target.value })}
                      placeholder="companyName"
                      maxLength={41}
                      className="font-mono text-xs"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    {visibleError && (
                      <p id={errorId} className="mt-1 text-xs text-destructive">
                        {visibleError}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    <Input
                      aria-label={`Libellé du champ ${n}`}
                      value={row.label}
                      onChange={(e) => update(row.uid, { label: e.target.value })}
                      placeholder="Dénomination sociale"
                      maxLength={200}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      aria-label={`Exemple du champ ${n}`}
                      value={row.placeholder}
                      onChange={(e) => update(row.uid, { placeholder: e.target.value })}
                      placeholder="Ex : AFRIQUE TECH SARL"
                      maxLength={200}
                    />
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Supprimer le champ ${n}${row.key ? ` (${row.key})` : ""}`}
                      onClick={() => removeRow(row.uid)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={addRow} disabled={full}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter un champ
        </Button>
        <p className="text-xs text-muted-foreground">
          {rows.length} / {TEMPLATE_FIELDS_MAX} champs
        </p>
      </div>
    </div>
  )
}
