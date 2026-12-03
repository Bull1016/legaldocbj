import { pool } from "@/lib/db"
import { seedDatabase } from "@/lib/db/seed"

// Usage : pnpm db:seed (lit .env via --env-file)
seedDatabase()
  .catch((error) => {
    console.error("Échec du seed :", error)
    process.exitCode = 1
  })
  .finally(() => pool.end())
