/** Erreur dont le message peut être montré tel quel à l'utilisateur. */
export class ActionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ActionError"
  }
}
