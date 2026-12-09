# drizzle — Migrations SQL générées

Ne pas éditer à la main sans raison : ces fichiers sont générés par `pnpm db:generate` depuis `lib/db/schema.ts`. La procédure complète est dans [`lib/db/CLAUDE.md`](../lib/db/CLAUDE.md).

- Relire chaque SQL généré ; commiter le SQL **et** le snapshot (`meta/`).
- Nouvelles FK/CHECK sur des tables existantes : `NOT VALID`, puis validation dans une migration séparée.
- La CI contrôle que les migrations sont à jour avec le schéma.
