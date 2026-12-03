import { sql } from "drizzle-orm"
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"

// Sonde de disponibilité (moniteur externe, Playwright) : ne révèle aucun détail.
export async function GET() {
  const started = Date.now()
  try {
    await db.execute(sql`select 1`)
    return NextResponse.json(
      { status: "ok", database: "ok", latencyMs: Date.now() - started },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (error) {
    logger.error("Health check : base de données injoignable", { error })
    return NextResponse.json({ status: "degraded", database: "error" }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
