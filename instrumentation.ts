import type { Instrumentation } from "next"

// Toute erreur non rattrapée d'une page, d'une route ou d'une server action
// est journalisée de façon structurée, avec son digest (affiché à l'utilisateur
// sur la page d'erreur), ce qui permet de retrouver l'incident dans les logs.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const err = error as Error & { digest?: string }
  const { logger } = await import("@/lib/logger")
  // Client parti pendant le streaming de la réponse : bruit, pas un incident.
  const clientGone = /destination stream errored|aborted/i.test(err.message ?? "")
  logger[clientGone ? "warn" : "error"](clientGone ? "Réponse interrompue par le client" : "Erreur serveur non rattrapée", {
    digest: err.digest,
    error: err,
    method: request.method,
    path: request.path.split("?")[0],
    routePath: context.routePath,
    routeType: context.routeType,
    renderSource: context.renderSource,
  })
}
