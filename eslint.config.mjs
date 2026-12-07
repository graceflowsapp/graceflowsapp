import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "node_modules/**",
      "push-worker/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],
  },
  // Backend boundary: only src/backend talks to Firebase and the raw data store.
  // Screens and components call the functions src/backend exports (session, church, actions, ...).
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/backend/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["firebase", "firebase/*"], message: "Firebase is only used inside src/backend. Add a function there instead." },
            { group: ["@/backend/firebase", "@/backend/store"], message: "Use a src/backend function (e.g. session.ts, church.ts) instead of the raw store." },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
