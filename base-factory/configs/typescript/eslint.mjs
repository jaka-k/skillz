// Managed by skillz. Re-running `npx jaka-k/skillz` updates this file: put project rules in eslint.config.mjs.
// Wire it in: import skillz from "./.skillz/eslint.mjs"; then spread ...skillz last in the config array.
import tseslint from "typescript-eslint";

export default [
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: true },
    },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      // Promises: every promise is awaited, returned or handled; no async function where void is expected.
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      // Conditions the types already decide are dead code or a wrong type.
      "@typescript-eslint/no-unnecessary-condition": "error",
      "@typescript-eslint/prefer-nullish-coalescing": "error",
      // Type-only imports are erased, so a type never pulls a module into a bundle.
      "@typescript-eslint/consistent-type-imports": ["error", { prefer: "type-imports", fixStyle: "separate-type-imports" }],
    },
  },
  {
    // No undefined in .ts types. Component props in .tsx may stay optional.
    files: ["**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "TSUndefinedKeyword",
          message: "No undefined in .ts types: handle it where it appears, or use null or a discriminated union.",
        },
        {
          selector: "TSPropertySignature[optional=true]",
          message: "No optional properties in .ts types: use null, a default or a discriminated union.",
        },
      ],
    },
  },
];
