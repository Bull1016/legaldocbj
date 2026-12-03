// Comptes de test, créés uniquement dans la base E2E locale.
export const E2E_USERS = {
  client: { email: "client@e2e.test", password: "client-e2e-password", name: "Client E2E", role: "client" },
  admin: { email: "admin@e2e.test", password: "admin-e2e-password", name: "Admin E2E", role: "admin" },
} as const
