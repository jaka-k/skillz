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
