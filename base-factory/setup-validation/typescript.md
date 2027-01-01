# TypeScript

Files in `.skillz/`: `tsconfig.json`, `eslint.mjs`, `dependency-cruiser.cjs`.

**Commit `.skillz/`.** The project's own configs import these files, so a fresh clone, CI or another developer needs them. If `.gitignore` lists `.skillz`, tell the user and remove that line. Re-running skillz only rewrites the files, which then shows up as a normal diff.

## Dependencies

Dev dependencies: `typescript`, `eslint`, `typescript-eslint`, `prettier`, `dependency-cruiser`. Use the package manager the lockfile shows: `pnpm-lock.yaml` → pnpm, `yarn.lock` → yarn, `bun.lock` or `bun.lockb` → bun, otherwise npm.

## tsconfig

- The project's root `tsconfig.json` extends the skillz file: `"extends": "./.skillz/tsconfig.json"`.
- If it already extends something (for example `@tsconfig/strictest` or a framework base), make `extends` an array with the skillz file last: `["<existing>", "./.skillz/tsconfig.json"]`. Later entries win.
- Remove `strict` and `noUncheckedIndexedAccess` from the project's `compilerOptions` when they are `true`. If the project sets either to `false`, that overrides skillz: ask the user.
- `extends` does not carry over `include`, `files` or paths that depend on where the file lives. Keep those in the project's file.
- In a monorepo, wire the root config, and check that each package's `tsconfig.json` extends the root.
- Next.js: after changing `paths` (for example removing the default `@/*` alias), run `next typegen`. The generated route types in `.next/types` still import through the old alias, and `tsc` fails until they are regenerated.
- `noUncheckedIndexedAccess` usually breaks existing code. Count the errors with `tsc --noEmit` and take them to step 6.

## ESLint

- The project needs a flat config (`eslint.config.{js,mjs,ts}`). If it still has `.eslintrc*`, ask the user before migrating. Do not migrate silently.
- Import the skillz config and spread it **last**, so its rules win over presets:
  ```js
  import skillz from "./.skillz/eslint.mjs";
  export default [...projectConfigs, ...skillz];
  ```
  With `defineConfig` or `tseslint.config`, add `...skillz` as the last argument.
- **Plugin clash:** the skillz config registers the `@typescript-eslint` plugin. If the project loads it from the same `typescript-eslint` package, there is no clash. If it loads `@typescript-eslint/eslint-plugin` directly at another version, ESLint fails with "Cannot redefine plugin". Align both on the `typescript-eslint` package.
- **`no-restricted-syntax` does not merge.** The last config that sets it replaces every earlier selector for the files it matches. If the project already uses `no-restricted-syntax`, combine its selectors with the two skillz ones in one entry, in the project config, scoped to `**/*.ts`. Tell the user, because this is the one skillz rule the project then carries itself.
- **`no-restricted-imports` does not merge either.** A folder-scoped block (for example stricter imports in a component library) replaces the project-wide bans for its files. Put the shared bans in a variable and spread them into every block.
- **ESLint does not read `.gitignore`.** Notes, scraped HTML, exported data and other non-source folders get linted and flood the output with warnings. Add them to `globalIgnores` before turning on `--max-warnings 0`.
- Typed linting (`projectService`) needs every linted `.ts` file to be in a tsconfig. Config files at the root (`eslint.config.mjs`, `*.config.ts`) often are not. Add them to the project's ignores, or to `allowDefaultProject` if they must be linted.
- Duplicates to look for: `no-explicit-any`, `consistent-type-assertions`, `switch-exhaustiveness-check`, `no-floating-promises`, `no-misused-promises`, `await-thenable`, `no-unnecessary-condition`, `prefer-nullish-coalescing` and `consistent-type-imports` already set in the project config.
- `no-floating-promises`, `no-misused-promises` and `no-unnecessary-condition` often flag existing code (async event handlers, defensive checks). Count the errors and take them to step 6, like `noUncheckedIndexedAccess`.
- Next.js and React projects: keep `eslint-config-next` and `eslint-plugin-react-hooks` as they are, and spread skillz after them.
- Run the package manager's peer check (`pnpm peers check`, `npm ls`). On ESLint 10, `eslint-config-next` may still pull in plugins whose peer range ends at ESLint 9 (for example `eslint-plugin-import`). It usually runs, but tell the user so they can choose to pin ESLint 9 or wait for the preset.
- Scripts to add if missing: `"lint": "eslint --max-warnings 0"`, `"typecheck": "tsc --noEmit"`, `"format:check": "prettier --check ."`, and `lint:deps` (below).

## Prettier

- Prettier runs from the lint hook. It needs no skillz file. If the project has no Prettier config, it uses Prettier's defaults. Do not add a config unless the user asks.
- If the project has `eslint-plugin-prettier`, it now formats twice. Suggest removing it.

## dependency-cruiser

- Only for projects with packages: a folder where each child is a module with entry-point files at its root. Ask the user where that folder is. If there is none, skip dependency-cruiser and say so.
- Set it in `package.json`: `"skillz": { "packagesRoot": "src/packages" }`. The skillz config reads it from there.
- Add a script: `"lint:deps": "depcruise src --config .skillz/dependency-cruiser.cjs"`. Use the project's source folder in place of `src`.
- If the project already has `.dependency-cruiser.*`, do not replace it. Compare its rules with the skillz ones and ask the user which to keep.
- The lint hook does not run dependency-cruiser. It runs through the script, and later in pre-commit.

## Prove it bites

Break each rule once in a scratch `.ts` file, watch it fail, then delete the file:

| Rule | Scratch code | Expected |
|---|---|---|
| `noUncheckedIndexedAccess` | `const a: string[] = []; const s: string = a[0];` | `tsc` error |
| `no-explicit-any` | `let x: any;` | ESLint error |
| `consistent-type-assertions` | `const n = 1 as number;` | ESLint error |
| `switch-exhaustiveness-check` | a `switch` over a union with one case missing | ESLint error |
| `no-floating-promises` | `async function f() {} f();` | ESLint error |
| `no-misused-promises` | `[1].forEach(async () => {});` | ESLint error |
| `await-thenable` | `await 1;` inside an async function | ESLint error |
| `no-unnecessary-condition` | `const s = "a"; if (s) {}` | ESLint error |
| `prefer-nullish-coalescing` | `declare const v: string \| null; const w = v \|\| "x";` | ESLint error |
| `consistent-type-imports` | `import { Foo } from "./foo";` used only as a type | ESLint error (auto-fixable) |
| no `undefined` | `type T = { a?: string; b: number \| undefined };` | two ESLint errors |
| `.tsx` props | `type P = { className?: string };` in a `.tsx` file | no error |
| dependency-cruiser | an import from another package's subfolder | `lint:deps` error |
| `server-only` (Next.js) | a `"use client"` component importing a module that starts with `import "server-only"` | `next build` error |
