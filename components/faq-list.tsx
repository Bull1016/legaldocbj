"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight, Search } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { buttonVariants } from "@/components/ui/button"

export type FaqEntry = {
  question: string
  answer: string
  keywords: string[]
  href: string
  cta: string
}

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
}

export function FaqList({ entries }: { entries: FaqEntry[] }) {
  const [query, setQuery] = useState("")
  const filtered = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean)
    if (words.length === 0) return entries
    return entries.filter((e) => {
      const haystack = normalize([e.question, e.answer, ...e.keywords].join(" "))
      return words.every((w) => haystack.includes(w))
    })
  }, [entries, query])

  return (
    <div className="space-y-6">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher : SARL, casier judiciaire, tarifs, contrat…"
          aria-label="Rechercher dans la FAQ"
          className="pl-9"
        />
      </div>

      {filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Aucune réponse ne correspond.{" "}
          <Link href="/conseil-juridique" className="text-primary underline underline-offset-2">
            Posez votre question à un juriste
          </Link>
          .
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((entry) => (
            <details key={entry.question} className="group rounded-xl border border-border bg-card p-5">
              <summary className="cursor-pointer list-none font-medium marker:hidden">
                <span className="flex items-center justify-between gap-4">
                  {entry.question}
                  <span className="text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true">
                    ›
                  </span>
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{entry.answer}</p>
              <Link href={entry.href} className={buttonVariants({ size: "sm", variant: "outline", className: "mt-4 gap-1.5" })}>
                {entry.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </details>
          ))}
        </div>
      )}
    </div>
  )
}
