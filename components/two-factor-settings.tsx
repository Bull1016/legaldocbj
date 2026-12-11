"use client"

import { useHydrated } from "@/lib/use-hydrated"
import { useState } from "react"
import { useRouter } from "next/navigation"
import QRCode from "qrcode"
import { toast } from "sonner"
import { ShieldCheck } from "lucide-react"
import { authClient, authErrorMessage } from "@/lib/auth-client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Setup = { totpURI: string; backupCodes: string[]; qrDataUrl: string; secret: string }

function BackupCodes({ codes }: { codes: string[] }) {
  return (
    <div className="rounded-lg border border-border bg-muted/40 p-4">
      <p className="text-sm font-medium">Codes de secours</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Conservez-les en lieu sûr : chacun permet une connexion si vous perdez votre téléphone. Ils ne seront plus
        affichés.
      </p>
      <ul className="mt-3 grid grid-cols-2 gap-1 font-mono text-sm">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
    </div>
  )
}

export function TwoFactorSettings({
  enabled,
  canDisable,
  redirectAfterEnable,
}: {
  enabled: boolean
  canDisable: boolean
  /** Page vers laquelle rediriger une fois l'activation confirmée (ex. back-office pour le personnel). */
  redirectAfterEnable?: string
}) {
  const router = useRouter()
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const [loading, setLoading] = useState(false)
  const hydrated = useHydrated()
  const [setup, setSetup] = useState<Setup | null>(null)
  const [newCodes, setNewCodes] = useState<string[] | null>(null)

  async function startSetup(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    const { data, error } = await authClient.twoFactor.enable({ password })
    if (error || !data || data.method !== "totp") {
      setLoading(false)
      toast.error(authErrorMessage(error, "Activation impossible"))
      return
    }
    const qrDataUrl = await QRCode.toDataURL(data.totpURI, { margin: 1, width: 200 })
    const secret = new URL(data.totpURI).searchParams.get("secret") ?? ""
    setSetup({ totpURI: data.totpURI, backupCodes: data.backupCodes, qrDataUrl, secret })
    setPassword("")
    setLoading(false)
  }

  async function confirmSetup(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    const { error } = await authClient.twoFactor.verifyTotp({ code })
    setLoading(false)
    if (error) {
      toast.error(authErrorMessage(error, "Code invalide"))
      return
    }
    toast.success("Vérification en deux étapes activée")
    if (redirectAfterEnable) {
      router.replace(redirectAfterEnable)
      return
    }
    router.refresh()
  }

  async function disable(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    const { error } = await authClient.twoFactor.disable({ password })
    setLoading(false)
    if (error) {
      toast.error(authErrorMessage(error, "Désactivation impossible"))
      return
    }
    setPassword("")
    toast.success("Vérification en deux étapes désactivée")
    router.refresh()
  }

  async function regenerate() {
    setLoading(true)
    const { data, error } = await authClient.twoFactor.generateBackupCodes({ password })
    setLoading(false)
    if (error || !data) {
      toast.error(authErrorMessage(error, "Génération impossible"))
      return
    }
    setPassword("")
    setNewCodes(data.backupCodes)
  }

  if (enabled) {
    return (
      <div className="space-y-5">
        <p className="flex items-center gap-2 text-sm font-medium text-success">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" /> La vérification en deux étapes est active.
        </p>
        {newCodes && <BackupCodes codes={newCodes} />}
        <form onSubmit={disable} className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="current-password">Mot de passe actuel</Label>
            <Input
              id="current-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={loading || !password} onClick={regenerate}>
              Générer de nouveaux codes de secours
            </Button>
            {canDisable && (
              <Button type="submit" variant="destructive" disabled={!hydrated || loading || !password}>
                Désactiver
              </Button>
            )}
          </div>
          {!canDisable && (
            <p className="text-xs text-muted-foreground">
              Obligatoire pour les comptes du personnel : elle ne peut pas être désactivée.
            </p>
          )}
        </form>
      </div>
    )
  }

  if (setup) {
    return (
      <div className="space-y-5">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Scannez ce QR code avec une application d&apos;authentification (Google Authenticator, Aegis, 1Password…).</li>
          <li>Saisissez le code à six chiffres affiché pour confirmer.</li>
        </ol>
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL générée localement */}
        <img src={setup.qrDataUrl} alt="QR code de configuration" width={200} height={200} className="rounded-md border" />
        <p className="text-xs text-muted-foreground">
          Saisie manuelle : <code className="break-all font-mono text-foreground">{setup.secret}</code>
        </p>
        <BackupCodes codes={setup.backupCodes} />
        <form onSubmit={confirmSetup} className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="totp-code">Code de vérification</Label>
            <Input
              id="totp-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              required
            />
          </div>
          <Button type="submit" disabled={!hydrated || loading || code.length !== 6}>
            {loading ? "Vérification…" : "Activer"}
          </Button>
        </form>
      </div>
    )
  }

  return (
    <form onSubmit={startSetup} className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Confirmez votre mot de passe pour configurer une application d&apos;authentification.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="setup-password">Mot de passe</Label>
        <Input
          id="setup-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </div>
      <Button type="submit" disabled={!hydrated || loading || !password}>
        {loading ? "Préparation…" : "Configurer la vérification en deux étapes"}
      </Button>
    </form>
  )
}
