import { Download, FileText } from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { buildLayout, type FormDefinition, type FormFieldDef, type FormGroupDef } from "@/lib/form-logic"
import { displayFieldValue } from "@/lib/request-schema"

export type AnswerRow = {
  /** UUID public de la valeur (lien de téléchargement des pièces). */
  publicId: string
  fieldId: number
  fieldKey: string
  itemIndex: number | null
  value: string | null
  fileUrl: string | null
  fileName: string | null
}

type SectionItem =
  | { kind: "field"; field: FormFieldDef; row: AnswerRow }
  | { kind: "group"; group: FormGroupDef; columns: FormFieldDef[]; indexes: number[] }

function AnswerValue({ row, field }: { row: AnswerRow; field: FormFieldDef | undefined }) {
  if (row.fileUrl) {
    return (
      <a
        href={`/api/documents/${row.publicId}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-2 text-primary underline-offset-2 hover:underline"
      >
        <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="break-all">{row.fileName ?? "Fichier joint"}</span>
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </a>
    )
  }
  return <span className="whitespace-pre-wrap break-words">{displayFieldValue(field, row.value)}</span>
}

/**
 * Réponses d'une demande, rangées par étape ; un bloc répétable devient un tableau
 * (une ligne par élément : « Associé 1 », « Associé 2 »…). `definition` doit inclure les
 * éléments archivés pour garder les libellés des anciennes demandes.
 */
export function RequestAnswersView({ definition, values, emptyText }: { definition: FormDefinition; values: AnswerRow[]; emptyText: string }) {
  if (values.length === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>

  const layout = buildLayout(definition)
  const fieldsById = new Map(definition.fields.map((f) => [f.id, f]))
  const rootValue = new Map(values.filter((v) => v.itemIndex === null).map((v) => [v.fieldId, v]))
  const itemValue = (fieldId: number, index: number) => values.find((v) => v.fieldId === fieldId && v.itemIndex === index)
  // Valeurs de champs supprimés avant l'archivage (pas de clé étrangère) : listées à part.
  const orphans = values.filter((v) => !fieldsById.has(v.fieldId))

  const sections = layout
    .map((step) => {
      const items = step.items.flatMap((item): SectionItem[] => {
        if (item.kind === "field") {
          const row = rootValue.get(item.field.id)
          return row ? [{ kind: "field", field: item.field, row }] : []
        }
        const fieldIds = new Set(item.fields.map((f) => f.id))
        const indexes = [...new Set(values.filter((v) => fieldIds.has(v.fieldId) && v.itemIndex !== null).map((v) => v.itemIndex!))].sort(
          (a, b) => a - b
        )
        const columns = item.fields.filter((f) => indexes.some((i) => itemValue(f.id, i)))
        return indexes.length > 0 ? [{ kind: "group", group: item.group, columns, indexes }] : []
      })
      return { step, items }
    })
    .filter((s) => s.items.length > 0)

  return (
    <div className="flex flex-col gap-6">
      {sections.map(({ step, items }) => (
        <section key={step.key} className="flex flex-col gap-3">
          {(sections.length > 1 || step.step.id !== null) && (
            <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{step.step.title}</h4>
          )}
          <dl className="flex flex-col gap-3">
            {items.map((item) =>
              item.kind === "field" ? (
                <div key={item.field.id} className="grid gap-1 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
                  <dt className="font-medium text-muted-foreground">{item.field.label}</dt>
                  <dd>
                    <AnswerValue row={item.row} field={item.field} />
                  </dd>
                </div>
              ) : (
                <div key={`g${item.group.id}`} className="flex flex-col gap-2">
                  <dt className="text-sm font-medium">{item.group.label}</dt>
                  <dd className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-28">{item.group.itemLabel}</TableHead>
                          {item.columns.map((f) => (
                            <TableHead key={f.id}>{f.label}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {item.indexes.map((index) => (
                          <TableRow key={index}>
                            <TableCell className="font-medium">
                              {item.group.itemLabel} {index + 1}
                            </TableCell>
                            {item.columns.map((f) => {
                              const row = itemValue(f.id, index)
                              return (
                                <TableCell key={f.id} className="align-top whitespace-normal">
                                  {row ? <AnswerValue row={row} field={f} /> : <span className="text-muted-foreground">—</span>}
                                </TableCell>
                              )
                            })}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </dd>
                </div>
              )
            )}
          </dl>
        </section>
      ))}
      {orphans.length > 0 && (
        <section className="flex flex-col gap-3">
          <h4 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Autres informations</h4>
          <dl className="flex flex-col gap-3">
            {orphans.map((row) => (
              <div key={row.publicId} className="grid gap-1 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
                <dt className="font-medium text-muted-foreground">
                  {row.fieldKey}
                  {row.itemIndex !== null ? ` (${row.itemIndex + 1})` : ""}
                </dt>
                <dd>
                  <AnswerValue row={row} field={undefined} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  )
}
