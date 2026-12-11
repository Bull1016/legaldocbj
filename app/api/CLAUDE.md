# app/api — Route handlers

Chargé quand on touche aux routes API. Le contexte général est dans [`app/CLAUDE.md`](../CLAUDE.md).

## Routes

| Route | Rôle |
|---|---|
| `auth/[...all]` | Better Auth (config dans `lib/auth.ts`) |
| `documents/[id]` | Téléchargement authentifié et journalisé, `Content-Disposition: attachment` + CSP `sandbox`. Sert les pièces du client (`request_value`) et les documents finaux (`request_deliverable`, non archivés pour le client) au propriétaire ou au personnel |
| `acts/[id]` | Brouillon d'un acte généré (lot E1), Word ou PDF (`?format=pdf`), construit à la demande : personnel avec 2FA seulement (sinon 404), journalisé (`ACT_DRAFT_ACCESSED`) |
| `invoices/[id]` | Reçu PDF d'un paiement, généré à la demande (`lib/invoice-pdf.ts`), `attachment`, journalisé (`INVOICE_ACCESSED`). Client payeur ou personnel ; sinon 404 |
| `uploads` | Jeton de téléversement Vercel Blob : `requests/{userId}/` pour le client (PDF/JPEG/PNG), `deliverables/{requestPublicId}/` réservé au personnel avec 2FA (+ DOCX) |
| `webhooks/fedapay` | Webhook signé (HMAC, `lib/fedapay-webhook.ts`) |
| `cron/data-retention`, `cron/daily` | Protégées par `CRON_SECRET`, planifiées dans `vercel.json` |
| `unsubscribe` | Désinscription des relances par jeton : **POST** seulement (bouton de `/desinscription`, un clic RFC 8058) ; GET redirige vers la page sans rien changer |
| `health` | Sonde de disponibilité |
| `account/export` | Export ZIP des données du compte connecté (lot H) : `donnees.json` + fichiers, 1 toutes les 10 min (429), journalisé (`ACCOUNT_DATA_EXPORTED`) |

## Webhook FedaPay (fait foi)

- Vérifie la signature, le **montant** et la **devise**, puis appelle `processPaymentSuccess` (idempotent) ou `markPaymentFailed`. Un montant différent du total figé de la demande (`PaymentAmountMismatchError`, lot D) → 400 + alerte `fedapay-total-demande-incoherent`, rien n'est validé.
- Type d'événement dans `name` ; ressource sous la clé `"v1/transaction"` → utiliser `extractFedaPayTransaction`.
- Toute anomalie → `alertOps()` (`lib/alerts.ts`).

## Crons

- `/api/cron/daily` : expiration des abonnements, rappels d'échéance (abonnement J-5, obligations J-7), reçus manquants des paiements approuvés (`issueMissingInvoices`), relance des brouillons non payés (`sendDraftReminders`, J+1 puis J+3).
- `/api/cron/data-retention` : pièces, documents finaux, messages et actes générés des demandes clôturées supprimés après 5 ans, comptes inactifs anonymisés après 3 ans (`anonymizeUser`, partagée avec la suppression à la demande), paiements supprimés après 10 ans avec leur reçu (cascade), sauf `legalHold`.

## Règles

- Personnel et demandes (D9) : `documents`, `acts`, `invoices` et le jeton `deliverables/` de `uploads` vérifient `canStaffAccessRequest` (`lib/request-access.ts`) ; un agent reçoit 404 pour une demande d'un autre agent. Reçu d'abonnement : client payeur ou admin.
- Identifiants dans les URL : `publicId` uniquement (`parsePublicId`, `notFound()` si invalide).
- Logs : `logger.*` (`lib/logger.ts`), jamais `console.*`.
- Toute correction touchant webhook, cron ou droits d'accès s'accompagne d'un test (voir [`tests/CLAUDE.md`](../../tests/CLAUDE.md)).
