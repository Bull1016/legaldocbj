// Journalisation structurée (une ligne JSON par événement) : lisible dans les logs
// Vercel et exploitable par un drain (Datadog, Axiom, Better Stack…).

type Level = "debug" | "info" | "warn" | "error"
type Context = Record<string, unknown>

const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|cookie|signature|api[-_]?key/i

function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== "object") return value
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack?.split("\n").slice(0, 8).join("\n") }
  }
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1))
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, v]) => [key, SENSITIVE_KEY.test(key) ? "[masqué]" : redact(v, depth + 1)])
  )
}

function write(level: Level, message: string, context?: Context) {
  const entry = { level, msg: message, time: new Date().toISOString(), ...(redact(context ?? {}) as Context) }
  const line = JSON.stringify(entry)
  if (level === "error") console.error(line)
  else if (level === "warn") console.warn(line)
  else console.log(line)
}

export const logger = {
  debug: (message: string, context?: Context) => {
    if (process.env.NODE_ENV !== "production") write("debug", message, context)
  },
  info: (message: string, context?: Context) => write("info", message, context),
  warn: (message: string, context?: Context) => write("warn", message, context),
  error: (message: string, context?: Context) => write("error", message, context),
}
