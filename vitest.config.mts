import path from "node:path"
import { defineConfig } from "vitest/config"

const alias = {
  "@": path.resolve(__dirname),
  "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts"),
}

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          // Base partagée : un seul processus, fichiers exécutés l'un après l'autre.
          pool: "forks",
          maxWorkers: 1,
          fileParallelism: false,
          setupFiles: ["tests/integration/setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
})
