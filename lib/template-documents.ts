// Export des modèles d'actes remplis en PDF ou Word (.docx), généré dans le
// navigateur : le texte d'un modèle réservé n'est transmis qu'aux abonnés, donc
// aucun appel serveur n'est nécessaire. Les bibliothèques sont chargées à la
// demande (import dynamique) pour ne pas alourdir la page.

import { parseActTemplate, renderActNodes, type ActScope } from "@/lib/act-template"
import { formatDate } from "@/lib/format"

export type TemplateFormat = "pdf" | "docx"

export const TEMPLATE_FORMATS: Record<TemplateFormat, { label: string; extension: string; mime: string }> = {
  pdf: { label: "PDF", extension: "pdf", mime: "application/pdf" },
  docx: {
    label: "Word",
    extension: "docx",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
}

/**
 * Remplace les marqueurs {{clé}} par les valeurs saisies (ou le libellé entre crochets) et
 * {{date}}. Utilise le moteur des actes (`lib/act-template.ts`) : conditions {{#clé}} …
 * {{/clé}} comprises ; un marqueur inconnu est laissé tel quel.
 */
export function fillTemplate(
  text: string,
  fields: { key: string; label: string }[],
  values: Record<string, string>,
  date: Date = new Date()
): string {
  const parsed = parseActTemplate(text)
  if (parsed.ok) {
    const scope: ActScope = {}
    const labels: Record<string, string> = {}
    for (const field of fields) {
      const value = values[field.key]?.trim() ?? ""
      scope[field.key] = { raw: value, text: value }
      labels[field.key] = field.label
    }
    return renderActNodes(parsed.nodes, scope, { labels, date, keepUnknown: true }).text
  }
  // Modèle mal formé (section non fermée…) : simple remplacement, comme avant le lot E.
  let filled = text
  for (const field of fields) {
    filled = filled.replaceAll(`{{${field.key}}}`, values[field.key]?.trim() || `[${field.label}]`)
  }
  return filled.replaceAll("{{date}}", formatDate(date))
}

/** Nom de fichier sûr, sans accents ni caractères spéciaux. */
export function templateFileName(title: string, format: TemplateFormat): string {
  const base =
    title
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80) || "modele"
  return `${base}.${TEMPLATE_FORMATS[format].extension}`
}

/**
 * Remplace les caractères que la police PDF standard (WinAnsi) ne sait pas
 * encoder : espaces insécables fines (typographie française) par une espace,
 * tabulations par des espaces, le reste par « ? ».
 */
export function toEncodable(line: string, supported: ReadonlySet<number>): string {
  let out = ""
  for (const char of line.replace(/[    ]/g, " ").replace(/\t/g, "    ")) {
    out += supported.has(char.codePointAt(0)!) ? char : "?"
  }
  return out
}

/** Découpe une ligne en morceaux de largeur ≤ maxWidth (coupe dans un mot trop long). */
export function wrapLine(line: string, maxWidth: number, measure: (text: string) => number): string[] {
  if (line.trim() === "") return [""]
  const lines: string[] = []
  let current = ""
  for (const word of line.split(/(\s+)/)) {
    const candidate = current + word
    if (measure(candidate) <= maxWidth) {
      current = candidate
      continue
    }
    if (current.trim() !== "") lines.push(current.trimEnd())
    current = word.trimStart()
    // Mot plus large que la ligne : coupe caractère par caractère.
    while (measure(current) > maxWidth && current.length > 1) {
      let cut = current.length - 1
      while (cut > 1 && measure(current.slice(0, cut)) > maxWidth) cut--
      lines.push(current.slice(0, cut))
      current = current.slice(cut)
    }
  }
  if (current.trim() !== "" || lines.length === 0) lines.push(current.trimEnd())
  return lines
}

async function buildPdf(title: string, text: string): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts } = await import("pdf-lib")
  const pdf = await PDFDocument.create()
  pdf.setTitle(title)
  pdf.setCreator("LegalDoc BJ")
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const supported = new Set(font.getCharacterSet())

  const [pageWidth, pageHeight] = [595.28, 841.89] // A4
  const margin = 56
  const size = 11
  const lineHeight = size * 1.45
  const maxWidth = pageWidth - margin * 2

  let page = pdf.addPage([pageWidth, pageHeight])
  let y = pageHeight - margin

  const titleSize = 15
  for (const line of wrapLine(toEncodable(title, supported), maxWidth, (t) => bold.widthOfTextAtSize(t, titleSize))) {
    page.drawText(line, { x: margin, y: y - titleSize, size: titleSize, font: bold })
    y -= titleSize * 1.4
  }
  y -= lineHeight

  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    for (const line of wrapLine(toEncodable(raw, supported), maxWidth, (t) => font.widthOfTextAtSize(t, size))) {
      if (y - lineHeight < margin) {
        page = pdf.addPage([pageWidth, pageHeight])
        y = pageHeight - margin
      }
      if (line) page.drawText(line, { x: margin, y: y - size, size, font })
      y -= lineHeight
    }
  }
  return pdf.save()
}

async function buildDocx(title: string, text: string): Promise<Blob> {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx")
  const doc = new Document({
    title,
    creator: "LegalDoc BJ",
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [
      {
        children: [
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(title)] }),
          ...text
            .replace(/\r\n?/g, "\n")
            .split("\n")
            .map((line) => new Paragraph({ spacing: { after: 80 }, children: [new TextRun(line)] })),
        ],
      },
    ],
  })
  return Packer.toBlob(doc)
}

/** Construit le fichier du modèle rempli au format demandé. */
export async function buildTemplateFile(title: string, text: string, format: TemplateFormat): Promise<Blob> {
  if (format === "pdf") {
    const bytes = await buildPdf(title, text)
    return new Blob([bytes as BlobPart], { type: TEMPLATE_FORMATS.pdf.mime })
  }
  return buildDocx(title, text)
}
