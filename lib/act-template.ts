// Moteur des modèles d'actes (lot E1). Module PUR, sans dépendance serveur : utilisé par
// la bibliothèque de modèles (navigateur), l'éditeur des actes d'une démarche et la
// génération des actes d'une demande (serveur).
//
// Syntaxe :
//   {{cle}}                  valeur (texte affiché : montant « 1 000 000 FCFA », date « 01/02/2026 »…)
//   {{cle|lettres}}          nombre en toutes lettres (« un million ») ; {{cle|majuscules}}
//   {{#bloc}} … {{/bloc}}    bloc répétable : le contenu est répété pour chaque élément
//                            (dans le bloc, {{cle}} désigne d'abord un champ de l'élément) ;
//                            sinon, condition : affiché si la valeur est renseignée
//   {{^cle}} … {{/cle}}      affiché si la valeur est vide (ou le bloc sans élément)
//   {{#cle=Valeur}} … {{/cle}}  affiché si la valeur vaut « Valeur » (casse ignorée) ;
//                            {{^cle=Valeur}} : sinon
//   {{@date}} (ou {{date}}), {{@reference}}, {{@client}}, {{@demarche}}, {{@formule}},
//   {{@numero}} (rang de l'élément dans un bloc, à partir de 1)
//
// Une valeur vide ou un marqueur inconnu est rendu « [Libellé] » et signalé : l'agent
// complète l'acte avant de le publier.

import type { Answers, FormDefinition, FormFieldDef } from "@/lib/form-logic"
import { parseMultiValue } from "@/lib/form-logic"
import { displayFieldValue } from "@/lib/request-schema"

export const ACT_FILTERS = ["lettres", "majuscules"] as const
export type ActFilter = (typeof ACT_FILTERS)[number]

/** Profondeur maximale des sections imbriquées. */
export const ACT_MAX_DEPTH = 3

export const ACT_BUILTINS = ["@date", "@reference", "@client", "@demarche", "@formule", "@numero", "date"] as const

export const ACT_BUILTIN_LABELS: Record<(typeof ACT_BUILTINS)[number], string> = {
  "@date": "Date du jour",
  "@reference": "Référence de la demande",
  "@client": "Nom du client",
  "@demarche": "Nom de la démarche",
  "@formule": "Formule choisie",
  "@numero": "Rang de l'élément dans le bloc",
  date: "Date du jour",
}

export type ActScalar = { raw: string; text: string }
export type ActScope = { [key: string]: ActScalar | ActScope[] | undefined }

export type ActNode =
  | { kind: "text"; value: string }
  | { kind: "var"; name: string; filters: ActFilter[]; source: string }
  | { kind: "section"; name: string; inverted: boolean; equals: string | null; children: ActNode[] }

export type ActParseResult = { ok: true; nodes: ActNode[] } | { ok: false; error: string }

const TAG_RE = /\{\{([^{}]*)\}\}/g
const NAME_RE = /^@?[A-Za-z_][A-Za-z0-9_]*$/

function isBuiltin(name: string) {
  return (ACT_BUILTINS as readonly string[]).includes(name)
}

/** Analyse un modèle. Erreur lisible (en français) si une section est mal fermée. */
export function parseActTemplate(text: string): ActParseResult {
  const source = text.replace(/\r\n?/g, "\n")
  const root: ActNode[] = []
  const stack: { node: Extract<ActNode, { kind: "section" }>; open: string }[] = []
  const current = () => (stack.length > 0 ? stack[stack.length - 1].node.children : root)

  let cursor = 0
  // Texte en attente : une balise de section seule sur sa ligne n'y laisse pas de ligne vide.
  let pending = ""
  // Vrai si `pending` commence au début d'une ligne (rien d'autre avant sur la ligne).
  let pendingStartsLine = true
  const flush = () => {
    if (pending) current().push({ kind: "text", value: pending })
    pending = ""
  }

  for (const match of source.matchAll(TAG_RE)) {
    const start = match.index
    const end = start + match[0].length
    pending += source.slice(cursor, start)
    cursor = end
    const inner = match[1].trim()
    const sigil = inner[0]
    let standalone = false

    if (sigil === "#" || sigil === "^" || sigil === "/") {
      // Balise seule sur sa ligne : on retire l'indentation et le retour à la ligne.
      const lineStart = pending.lastIndexOf("\n") + 1
      const before = pending.slice(lineStart)
      const nextNewline = source.indexOf("\n", end)
      const after = source.slice(end, nextNewline === -1 ? source.length : nextNewline)
      if (/^[ \t]*$/.test(before) && /^[ \t]*$/.test(after) && (lineStart > 0 || pendingStartsLine)) {
        pending = pending.slice(0, lineStart)
        cursor = nextNewline === -1 ? source.length : nextNewline + 1
        standalone = true
      }
    }

    if (sigil === "#" || sigil === "^") {
      const body = inner.slice(1).trim()
      const eq = body.indexOf("=")
      const name = (eq === -1 ? body : body.slice(0, eq)).trim()
      const equals = eq === -1 ? null : body.slice(eq + 1).trim()
      if (!NAME_RE.test(name) || name.startsWith("@")) {
        return { ok: false, error: `Section invalide : « {{${inner}}} »` }
      }
      if (equals === "") return { ok: false, error: `Valeur manquante après « = » : « {{${inner}}} »` }
      if (stack.length >= ACT_MAX_DEPTH) {
        return { ok: false, error: `Trop de sections imbriquées (${ACT_MAX_DEPTH} au maximum) : « {{${inner}}} »` }
      }
      flush()
      pendingStartsLine = standalone
      const node: Extract<ActNode, { kind: "section" }> = { kind: "section", name, inverted: sigil === "^", equals, children: [] }
      current().push(node)
      stack.push({ node, open: inner })
      continue
    }

    if (sigil === "/") {
      const name = inner.slice(1).trim()
      const top = stack[stack.length - 1]
      if (!top) return { ok: false, error: `« {{/${name}}} » ferme une section qui n'est pas ouverte` }
      if (top.node.name !== name) {
        return { ok: false, error: `« {{${top.open}}} » doit être fermée par « {{/${top.node.name}}} » avant « {{/${name}}} »` }
      }
      flush()
      pendingStartsLine = standalone
      stack.pop()
      continue
    }

    const [rawName, ...rawFilters] = inner.split("|").map((part) => part.trim())
    if (!NAME_RE.test(rawName) || (rawName.startsWith("@") && !isBuiltin(rawName))) {
      return { ok: false, error: `Marqueur invalide : « {{${inner}}} »` }
    }
    const filters: ActFilter[] = []
    for (const filter of rawFilters) {
      if (!(ACT_FILTERS as readonly string[]).includes(filter)) {
        return { ok: false, error: `Filtre inconnu « ${filter} » (possibles : ${ACT_FILTERS.join(", ")})` }
      }
      filters.push(filter as ActFilter)
    }
    flush()
    pendingStartsLine = false
    current().push({ kind: "var", name: rawName, filters, source: match[0] })
  }
  pending += source.slice(cursor)
  flush()

  if (stack.length > 0) {
    const top = stack[stack.length - 1]
    return { ok: false, error: `« {{${top.open}}} » n'est pas fermée (ajoutez « {{/${top.node.name}}} »)` }
  }
  return { ok: true, nodes: root }
}

// ---------------------------------------------------------------------------
// Nombres en lettres
// ---------------------------------------------------------------------------

const UNITS = [
  "zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix",
  "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf",
]
const TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"]

function below100(n: number): string {
  if (n < 20) return UNITS[n]
  const tens = Math.floor(n / 10)
  const unit = n % 10
  if (tens === 7 || tens === 9) {
    if (tens === 7 && unit === 1) return "soixante et onze"
    return `${TENS[tens]}-${UNITS[10 + unit]}`
  }
  if (unit === 0) return tens === 8 ? "quatre-vingts" : TENS[tens]
  if (unit === 1 && tens !== 8) return `${TENS[tens]} et un`
  return `${TENS[tens]}-${UNITS[unit]}`
}

/** `plural` faux devant « mille » : « deux cent mille », « quatre-vingt mille ». */
function below1000(n: number, plural: boolean): string {
  const hundreds = Math.floor(n / 100)
  const rest = n % 100
  let out: string
  if (hundreds === 0) out = below100(rest)
  else {
    const head = hundreds === 1 ? "cent" : `${UNITS[hundreds]} cent${rest === 0 && plural ? "s" : ""}`
    out = rest === 0 ? head : `${head} ${below100(rest)}`
  }
  return plural ? out : out.replace(/quatre-vingts$/, "quatre-vingt")
}

/** Entier positif en toutes lettres (orthographe traditionnelle), jusqu'à 999 milliards. */
export function numberToFrenchWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0 || n >= 1e12) return String(n)
  if (n === 0) return "zéro"
  const parts: string[] = []
  let rest = n
  for (const [size, name] of [[1e9, "milliard"], [1e6, "million"]] as const) {
    const q = Math.floor(rest / size)
    if (q > 0) parts.push(`${below1000(q, true)} ${name}${q > 1 ? "s" : ""}`)
    rest %= size
  }
  const thousands = Math.floor(rest / 1000)
  if (thousands > 0) parts.push(thousands === 1 ? "mille" : `${below1000(thousands, false)} mille`)
  rest %= 1000
  if (rest > 0) parts.push(below1000(rest, true))
  return parts.join(" ")
}

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------

export type ActMissing = { marker: string; label: string; placeholder: string }

export type ActRenderOptions = {
  /** Libellé affiché entre crochets pour une valeur vide, par marqueur. */
  labels?: Record<string, string>
  /** Valeurs des marqueurs @… (référence, client…), sauf @date et @numero. */
  meta?: Partial<Record<"@reference" | "@client" | "@demarche" | "@formule", string>>
  date?: Date
  /** Marqueur inconnu laissé tel quel au lieu de « [marqueur] » (bibliothèque de modèles). */
  keepUnknown?: boolean
}

export type ActRenderResult = {
  text: string
  /** Valeurs vides ou marqueurs inconnus, rendus « [Libellé] » (un par marqueur). */
  missing: ActMissing[]
}

type Frame = { scope: ActScope; index: number | null }

function isList(value: ActScalar | ActScope[] | undefined): value is ActScope[] {
  return Array.isArray(value)
}

function lookup(name: string, frames: Frame[]): ActScalar | ActScope[] | undefined {
  for (let i = frames.length - 1; i >= 0; i--) {
    if (Object.hasOwn(frames[i].scope, name)) return frames[i].scope[name]
  }
  return undefined
}

function normalize(value: string) {
  return value.normalize("NFC").trim().toLocaleLowerCase("fr-FR")
}

function isTruthy(value: ActScalar | ActScope[] | undefined): boolean {
  if (value === undefined) return false
  if (isList(value)) return value.length > 0
  const raw = value.raw.trim()
  return raw !== "" && raw !== "false" && raw !== "[]"
}

function matchesValue(value: ActScalar | ActScope[] | undefined, expected: string): boolean {
  if (value === undefined || isList(value)) return false
  const target = normalize(expected)
  if (value.raw.startsWith("[")) {
    const list = parseMultiValue(value.raw)
    if (list.length > 0) return list.some((item) => normalize(item) === target)
  }
  return normalize(value.raw) === target
}

function applyFilters(value: ActScalar, filters: ActFilter[]): string {
  let text = value.text
  for (const filter of filters) {
    if (filter === "lettres") {
      const digits = value.raw.replace(/[\s  ]/g, "")
      if (/^\d+$/.test(digits)) text = numberToFrenchWords(Number(digits))
    } else if (filter === "majuscules") {
      text = text.toLocaleUpperCase("fr-FR")
    }
  }
  return text
}

/** Rend un modèle analysé avec les valeurs d'un contexte. */
export function renderActNodes(nodes: ActNode[], scope: ActScope, options: ActRenderOptions = {}): ActRenderResult {
  const date = options.date ?? new Date()
  const missing = new Map<string, ActMissing>()
  const placeholderFor = (name: string) => {
    const label = options.labels?.[name] ?? name
    const placeholder = `[${label}]`
    if (!missing.has(name)) missing.set(name, { marker: name, label, placeholder })
    return placeholder
  }

  const renderVar = (node: Extract<ActNode, { kind: "var" }>, frames: Frame[]): string => {
    if (node.name === "@date" || node.name === "date") {
      return date.toLocaleDateString("fr-FR", { timeZone: "Africa/Porto-Novo" })
    }
    if (node.name === "@numero") {
      const frame = [...frames].reverse().find((f) => f.index !== null)
      return frame ? String(frame.index! + 1) : placeholderFor(node.name)
    }
    if (node.name.startsWith("@")) {
      const value = options.meta?.[node.name as keyof NonNullable<ActRenderOptions["meta"]>]
      return value ? applyFilters({ raw: value, text: value }, node.filters) : placeholderFor(node.name)
    }
    const value = lookup(node.name, frames)
    if (value === undefined && options.keepUnknown) return node.source
    if (value === undefined || isList(value) || value.raw.trim() === "") return placeholderFor(node.name)
    return applyFilters(value, node.filters)
  }

  const walk = (list: ActNode[], frames: Frame[]): string => {
    let out = ""
    for (const node of list) {
      if (node.kind === "text") out += node.value
      else if (node.kind === "var") out += renderVar(node, frames)
      else {
        const value = lookup(node.name, frames)
        if (node.equals !== null) {
          if (matchesValue(value, node.equals) !== node.inverted) out += walk(node.children, frames)
        } else if (node.inverted) {
          if (!isTruthy(value)) out += walk(node.children, frames)
        } else if (isList(value)) {
          value.forEach((item, index) => {
            out += walk(node.children, [...frames, { scope: item, index }])
          })
        } else if (isTruthy(value)) {
          out += walk(node.children, frames)
        }
      }
    }
    return out
  }

  const text = walk(nodes, [{ scope, index: null }])
  return { text, missing: [...missing.values()] }
}

/** Analyse puis rend un modèle ; lève une erreur si le modèle est invalide. */
export function renderActTemplate(text: string, scope: ActScope, options: ActRenderOptions = {}): ActRenderResult {
  const parsed = parseActTemplate(text)
  if (!parsed.ok) throw new Error(parsed.error)
  return renderActNodes(parsed.nodes, scope, options)
}

/** Marqueurs « [Libellé] » encore présents dans un texte (après modification par l'agent). */
export function remainingMissing(text: string, missing: ActMissing[]): ActMissing[] {
  return missing.filter((m) => text.includes(m.placeholder))
}

// ---------------------------------------------------------------------------
// Contexte construit depuis les réponses d'une demande
// ---------------------------------------------------------------------------

/**
 * Correspondance marqueur → source : un marqueur du modèle prend la valeur d'un champ
 * ou d'un bloc du questionnaire. « bloc.marqueur » vise un champ dans un bloc répétable.
 * Sans correspondance, un marqueur désigne le champ (ou le bloc) de même clé.
 */
export type ActMapping = Record<string, string>

const MAPPING_MARKER_RE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/

function scalarFor(field: FormFieldDef, raw: string | undefined): ActScalar {
  const value = raw ?? ""
  return { raw: value, text: value === "" ? "" : displayFieldValue(field, value) }
}

/**
 * Contexte d'un acte : chaque champ (hors pièces jointes) par sa clé, chaque bloc par sa
 * clé (liste d'éléments), puis les alias de la correspondance. `labels` : libellé de
 * chaque marqueur pour « [Libellé] ».
 */
export function buildActScope(
  def: FormDefinition,
  answers: Answers,
  mapping: ActMapping = {}
): { scope: ActScope; labels: Record<string, string> } {
  const scope: ActScope = {}
  const labels: Record<string, string> = {}
  const groupKeys = new Map(def.groups.map((g) => [g.id, g.key]))
  const fieldsByGroup = new Map<string, FormFieldDef[]>()

  for (const field of def.fields) {
    if (field.type === "file") continue
    labels[field.key] ??= field.label
    const groupKey = field.groupId !== null ? groupKeys.get(field.groupId) : undefined
    if (groupKey === undefined) {
      scope[field.key] = scalarFor(field, answers.values[field.key])
    } else {
      const list = fieldsByGroup.get(groupKey) ?? []
      list.push(field)
      fieldsByGroup.set(groupKey, list)
    }
  }
  for (const group of def.groups) {
    labels[group.key] ??= group.label
    const fields = fieldsByGroup.get(group.key) ?? []
    scope[group.key] = (answers.groups[group.key] ?? []).map((item) => {
      const itemScope: ActScope = {}
      for (const field of fields) itemScope[field.key] = scalarFor(field, item[field.key])
      return itemScope
    })
  }

  // Alias de premier niveau, puis alias dans les éléments des blocs.
  const entries = Object.entries(mapping)
  for (const [marker, source] of entries) {
    if (marker.includes(".")) continue
    scope[marker] = scope[source]
    if (labels[source]) labels[marker] = labels[source]
  }
  for (const [marker, source] of entries) {
    const dot = marker.indexOf(".")
    if (dot === -1) continue
    const section = marker.slice(0, dot)
    const inner = marker.slice(dot + 1)
    const items = scope[section]
    if (!isList(items)) continue
    for (const item of items) item[inner] = item[source]
    if (labels[source]) labels[inner] ??= labels[source]
  }
  return { scope, labels }
}

/** Libellé lisible d'une source (champ ou bloc) pour l'éditeur. */
export function actSourceOptions(def: FormDefinition): { value: string; label: string; group: string | null; isGroup: boolean }[] {
  const groups = new Map(def.groups.map((g) => [g.id, g]))
  const options: { value: string; label: string; group: string | null; isGroup: boolean }[] = []
  for (const group of def.groups) options.push({ value: group.key, label: `${group.label} (bloc)`, group: null, isGroup: true })
  for (const field of def.fields) {
    if (field.type === "file") continue
    const group = field.groupId !== null ? groups.get(field.groupId) : undefined
    options.push({ value: field.key, label: field.label, group: group?.key ?? null, isGroup: false })
  }
  return options
}

export type ActMarkerUse = {
  /** Nom du marqueur tel qu'écrit dans le modèle. */
  name: string
  /** Bloc répétable englobant (clé de section), ou null au premier niveau. */
  section: string | null
  kind: "value" | "section"
}

/** Marqueurs utilisés par un modèle (hors marqueurs @…), sans doublon. */
export function listActMarkers(nodes: ActNode[]): ActMarkerUse[] {
  const seen = new Map<string, ActMarkerUse>()
  const walk = (list: ActNode[], section: string | null) => {
    for (const node of list) {
      if (node.kind === "text") continue
      if (node.kind === "var") {
        if (isBuiltin(node.name)) continue
        const id = `${section ?? ""}.${node.name}`
        if (!seen.has(id)) seen.set(id, { name: node.name, section, kind: "value" })
        continue
      }
      const id = `${section ?? ""}.${node.name}`
      if (!seen.has(id)) seen.set(id, { name: node.name, section, kind: "section" })
      // Une section sans « = » peut être un bloc répétable : ses marqueurs s'y rattachent.
      walk(node.children, node.equals === null && !node.inverted ? node.name : section)
    }
  }
  walk(nodes, null)
  return [...seen.values()]
}

export type ActMappingCheck = {
  /** Correspondance inutilisable : enregistrement refusé. */
  errors: string[]
  /** Marqueurs sans valeur possible : ils seront rendus « [marqueur] ». */
  unresolved: string[]
}

/**
 * Contrôle un modèle et sa correspondance avec le questionnaire d'une démarche :
 * erreurs (modèle invalide, source inconnue) et marqueurs qui resteront vides.
 */
export function checkActMapping(def: FormDefinition, templateText: string, mapping: ActMapping): ActMappingCheck {
  const errors: string[] = []
  const parsed = parseActTemplate(templateText)
  if (!parsed.ok) return { errors: [parsed.error], unresolved: [] }

  const groupKeys = new Set(def.groups.map((g) => g.key))
  const groupOf = new Map<string, string | null>()
  const groupById = new Map(def.groups.map((g) => [g.id, g.key]))
  for (const field of def.fields) {
    if (field.type === "file") continue
    groupOf.set(field.key, field.groupId !== null ? (groupById.get(field.groupId) ?? null) : null)
  }

  for (const [marker, source] of Object.entries(mapping)) {
    if (!MAPPING_MARKER_RE.test(marker)) {
      errors.push(`Marqueur invalide dans la correspondance : « ${marker} »`)
      continue
    }
    if (!groupKeys.has(source) && !groupOf.has(source)) {
      errors.push(`« ${marker} » renvoie vers un champ inconnu du questionnaire (« ${source} »)`)
    }
  }
  if (errors.length > 0) return { errors, unresolved: [] }

  // Forme du contexte : un élément vide par bloc pour suivre les marqueurs des sections.
  const shape: Answers = { values: {}, groups: Object.fromEntries(def.groups.map((g) => [g.key, [{}]])) }
  const { scope } = buildActScope(def, shape, mapping)
  const unresolved = new Set<string>()
  const walk = (list: ActNode[], frames: ActScope[]) => {
    for (const node of list) {
      if (node.kind === "text") continue
      if (node.kind === "var" && isBuiltin(node.name)) continue
      const found = frames.some((frame) => Object.hasOwn(frame, node.name) && frame[node.name] !== undefined)
      if (!found) unresolved.add(node.name)
      if (node.kind === "section") {
        const value = frames.map((f) => f[node.name]).findLast((v) => v !== undefined)
        const inner = node.equals === null && !node.inverted && isList(value) ? [...frames, value[0] ?? {}] : frames
        walk(node.children, inner)
      }
    }
  }
  walk(parsed.nodes, [scope])
  return { errors, unresolved: [...unresolved] }
}
