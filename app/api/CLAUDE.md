# app/api — Route handlers

Chargé quand on touche aux routes API. Le contexte général est dans [`app/CLAUDE.md`](../CLAUDE.md).

## Routes

| Route | Rôle |
|---|---|
| `auth/[...all]` | Better Auth (config dans `lib/auth.ts`) |
| `documents/[id]` | Téléchargement authentifié et journalisé, `Content-Disposition: attachment` + CSP `sandbox` |
| `uploads` | Jeton de téléversement client Vercel Blob (liste blanche de `lib/uploads.ts`) |
| `webhooks/fedapay` | Webhook signé (HMAC, `lib/fedapay-webhook.ts`) |
| `cron/data-retention`, `cron/daily` | Protégées par `CRON_SECRET`, planifiées dans `vercel.json` |
| `health` | Sonde de disponibilité |

## Webhook FedaPay (fait foi)

- Vérifie la signature, le **montant** et la **devise**, puis appelle `processPaymentSuccess` (idempotent) ou `markPaymentFailed`.
- Type d'événement dans `name` ; ressource sous la clé `"v1/transaction"` → utiliser `extractFedaPayTransaction`.
- Toute anomalie → `alertOps()` (`lib/alerts.ts`).

## Crons

- `/api/cron/daily` : expiration des abonnements, rappels d'échéance (abonnement J-5, obligations J-7).
- `/api/cron/data-retention` : pièces des demandes clôturées supprimées après 5 ans, comptes inactifs anonymisés après 3 ans, paiements supprimés après 10 ans, sauf `legalHold`.

## Règles

- Identifiants dans les URL : `publicId` uniquement (`parsePublicId`, `notFound()` si invalide).
- Logs : `logger.*` (`lib/logger.ts`), jamais `console.*`.
- Toute correction touchant webhook, cron ou droits d'accès s'accompagne d'un test (voir [`tests/CLAUDE.md`](../../tests/CLAUDE.md)).
