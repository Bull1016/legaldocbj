"use client"

import { useState } from "react"
import { setTemplateAccessAction, setTemplatePublishedAction } from "@/app/actions/content"
import { StatusSwitch } from "@/components/status-switch"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatPrice } from "@/lib/status"

type TemplateRow = { id: number; title: string; published: boolean; isFree: boolean; price: number }

/** Colonne « État » : publié / brouillon. */
export function TemplatePublishedSwitch({ template }: { template: TemplateRow }) {
  return (
    <StatusSwitch
      checked={template.published}
      label={`Modèle « ${template.title} » publié`}
      onLabel="Publié"
      offLabel="Brouillon"
      confirmTitle={(next) => (next ? "Publier ce modèle ?" : "Repasser ce modèle en brouillon ?")}
      confirmDescription={(next) =>
        next
          ? `« ${template.title} » apparaîtra dans la bibliothèque publique des modèles.`
          : `« ${template.title} » sera retiré de la bibliothèque publique des modèles.`
      }
      confirmLabel={(next) => (next ? "Publier" : "Repasser en brouillon")}
      successMessage={(next) => (next ? "Modèle publié" : "Modèle repassé en brouillon")}
      onConfirm={(next) => setTemplatePublishedAction(template.id, next)}
    />
  )
}

/** Colonne « Accès » : gratuit / payant. Le passage en payant exige un prix. */
export function TemplateAccessSwitch({ template }: { template: TemplateRow }) {
  const [price, setPrice] = useState(template.price > 0 ? String(template.price) : "")
  const inputId = `tpl-price-${template.id}`

  return (
    <StatusSwitch
      checked={!template.isFree}
      label={`Modèle « ${template.title} » payant`}
      onLabel={template.isFree ? "Payant" : `Payant · ${formatPrice(template.price)}`}
      offLabel="Gratuit"
      confirmTitle={(paid) => (paid ? "Passer ce modèle en payant ?" : "Rendre ce modèle gratuit ?")}
      confirmDescription={(paid) =>
        paid
          ? `« ${template.title} » sera réservé aux entreprises abonnées. Indiquez son prix.`
          : `« ${template.title} » sera accessible à tous les visiteurs, sans abonnement.`
      }
      confirmLabel={(paid) => (paid ? "Passer en payant" : "Rendre gratuit")}
      extra={(paid) =>
        paid ? (
          <div className="space-y-2">
            <Label htmlFor={inputId}>Prix (XOF)</Label>
            <Input
              id={inputId}
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              autoFocus
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Ex : 10000"
            />
          </div>
        ) : null
      }
      successMessage={(paid) => (paid ? "Modèle passé en payant" : "Modèle rendu gratuit")}
      onConfirm={async (paid) => {
        if (!paid) return setTemplateAccessAction({ id: template.id, isFree: true })
        const value = Number(price)
        if (!price.trim() || !Number.isInteger(value) || value < 1) {
          return { ok: false, error: "Indiquez un prix entier supérieur à 0" }
        }
        return setTemplateAccessAction({ id: template.id, isFree: false, price: value })
      }}
    />
  )
}
