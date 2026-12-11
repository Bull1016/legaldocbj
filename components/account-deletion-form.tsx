"use client"

import { useState } from "react"
import { Loader2, MailCheck, Trash2 } from "lucide-react"
import { requestAccountDeletionAction } from "@/app/actions/account"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useHydrated } from "@/lib/use-hydrated"

/** Demande de suppression du compte : mot de passe, puis lien de confirmation par e-mail (lot H). */
export function AccountDeletionForm() {
  const hydrated = useHydrated()
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError("")
    const result = await requestAccountDeletionAction({ password })
    setLoading(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setPassword("")
    setSentTo(result.data.email)
  }

  if (sentTo) {
    return (
      <p className="flex items-start gap-2 rounded-md bg-muted p-3 text-sm">
        <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        <span>
          Un lien de confirmation a été envoyé à <strong>{sentTo}</strong>. Il est valable une heure ; votre compte ne
          sera supprimé qu&apos;après votre clic sur ce lien.
        </span>
      </p>
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 sm:max-w-sm">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="delete-password">Confirmez avec votre mot de passe</Label>
        <Input
          id="delete-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="destructive" disabled={!hydrated || loading || !password} className="self-start">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
        Recevoir le lien de suppression
      </Button>
    </form>
  )
}
