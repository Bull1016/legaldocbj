// Format de retour commun à toutes les server actions.
// En production, Next.js masque le message des exceptions levées par une action :
// on renvoie donc les erreurs attendues sous forme de valeur.
export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string }
