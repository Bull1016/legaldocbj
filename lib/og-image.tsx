import { ImageResponse } from "next/og"

// Images Open Graph (lot F4), 1200 × 630. Couleurs en dur : l'image est rendue hors du thème.
export const OG_SIZE = { width: 1200, height: 630 }
export const OG_CONTENT_TYPE = "image/png"

export function renderOgImage({ eyebrow, title, subtitle }: { eyebrow?: string | null; title: string; subtitle?: string | null }) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "linear-gradient(135deg, #141a29 0%, #23304f 100%)",
          color: "#f7f8fb",
        }}
      >
        <div style={{ display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: 1 }}>LegalDoc BJ</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {eyebrow ? (
            <div style={{ display: "flex", fontSize: 26, textTransform: "uppercase", letterSpacing: 3, color: "#9fb3e8" }}>{eyebrow}</div>
          ) : null}
          <div style={{ display: "flex", fontSize: title.length > 60 ? 56 : 68, fontWeight: 700, lineHeight: 1.1 }}>{title}</div>
          {subtitle ? <div style={{ display: "flex", fontSize: 30, color: "#c9d2e6", lineHeight: 1.35 }}>{subtitle}</div> : null}
        </div>
        <div style={{ display: "flex", fontSize: 24, color: "#9fb3e8" }}>Juristes · Prix tout compris · Suivi en ligne</div>
      </div>
    ),
    OG_SIZE
  )
}
