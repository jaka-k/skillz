---
paths:
  - "**/*.{ts,tsx}"
---

# TypeScript

## Enforced by

- `prettier` formats every edited file, then `eslint` lints it. Both run in the shared lint hook.
- `tsconfig`: `strict: true` and `noUncheckedIndexedAccess: true`.
- `typescript-eslint`: no `any` (`no-explicit-any`), no `as` casts (`consistent-type-assertions`), and switches over unions must be exhaustive (`switch-exhaustiveness-check`).
- `typescript-eslint`, promises: every promise is awaited, returned or handled (`no-floating-promises`), no async function where a `void` callback is expected (`no-misused-promises`), and `await` only on promises (`await-thenable`).
- `typescript-eslint`, conditions and imports: no conditions the types already decide (`no-unnecessary-condition`), `??` instead of `||` for defaults (`prefer-nullish-coalescing`), and type-only imports written as `import type` (`consistent-type-imports`).
- `no-restricted-syntax` in `**/*.ts`: bans the `undefined` type (`TSUndefinedKeyword`) and optional properties (`TSPropertySignature[optional=true]`).
- `dependency-cruiser` (`lint:deps`): code outside a module imports only its entry points, never its internals. The modules are listed in `package.json` under `skillz.modules`. No import cycles anywhere.

## Judgment

- **No `undefined` in my types:** in `.ts` files, types never contain `undefined` or `?:`. Where a library, an index or a lookup produces `undefined`, handle it on the spot: narrow it, give a default, or throw. A value that can really be absent is `null` or a discriminated union. Component props in `.tsx` may be optional.
- **No fire-and-forget promises:** await it, return it, or handle its rejection. When a promise really should run on its own, write `void promise` and handle its errors inside it. Event handlers that do async work call an async function and catch its errors there.
- **Parse at the boundary:** external data is `unknown` until a schema such as Zod parses it. After that, no casts.
- **Discriminated unions:** model variants with a shared literal tag, not a bag of optional fields.
- **`satisfies` over `as`:** check that a value fits a type without widening it.
- **Deep modules:** a package exposes a few small entry-point files. The implementation lives in subfolders. No barrel files that re-export everything.
- **Shared types in one place:** components and services import shared types. They never declare response shapes inline.

## Servers

- **Layered:** controllers → services → repositories. Controllers only delegate. Services hold the business logic. Repositories hold the queries.
