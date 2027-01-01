---
paths:
  - "**/*.{ts,tsx}"
---

# TypeScript

## Enforced by

- `prettier` formats every edited file, then `eslint` lints it. Both run in the shared lint hook.
- `tsconfig`: `strict: true` and `noUncheckedIndexedAccess: true`.
- `typescript-eslint`: no `any` (`no-explicit-any`), no `as` casts (`consistent-type-assertions`), and switches over unions must be exhaustive (`switch-exhaustiveness-check`).
- `no-restricted-syntax` in `**/*.ts`: bans the `undefined` type (`TSUndefinedKeyword`) and optional properties (`TSPropertySignature[optional=true]`).
- `dependency-cruiser`: code outside a package imports only its entry-point files, never its subfolders. No import cycles.

## Judgment

- **No `undefined` in my types:** in `.ts` files, types never contain `undefined` or `?:`. Where a library, an index or a lookup produces `undefined`, handle it on the spot: narrow it, give a default, or throw. A value that can really be absent is `null` or a discriminated union. Component props in `.tsx` may be optional.
- **Parse at the boundary:** external data is `unknown` until a schema such as Zod parses it. After that, no casts.
- **Discriminated unions:** model variants with a shared literal tag, not a bag of optional fields.
- **`satisfies` over `as`:** check that a value fits a type without widening it.
- **Deep modules:** a package exposes a few small entry-point files. The implementation lives in subfolders. No barrel files that re-export everything.
- **Shared types in one place:** components and services import shared types. They never declare response shapes inline.

## Servers

- **Layered:** controllers → services → repositories. Controllers only delegate. Services hold the business logic. Repositories hold the queries.
