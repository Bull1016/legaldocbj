"use client"

import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

/**
 * Faux pendant le rendu serveur et l'hydratation, vrai ensuite. Sert à désactiver
 * les boutons d'envoi tant que React n'a pas pris la main : sinon, sur un réseau
 * lent, un clic déclenche une soumission HTML native (GET) et la saisie est perdue.
 */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
}
