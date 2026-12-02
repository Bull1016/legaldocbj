import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Base UI : la composition passe par la prop `render`, jamais `asChild` (Radix).
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='asChild']",
          message: "Base UI n'a pas de prop asChild : utilisez render={<Link … />}.",
        },
      ],
    },
  },
  globalIgnores([".next/**", "node_modules/**", "drizzle/**", "next-env.d.ts", "public/**"]),
])
