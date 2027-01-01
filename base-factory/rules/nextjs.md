---
paths:
  - "**/app/**/*.{ts,tsx,js,jsx}"
  - "**/pages/**/*.{ts,tsx,js,jsx}"
  - "**/next.config.*"
  - "**/{middleware,proxy}.{ts,js}"
---

# Next.js

## Enforced by

- `eslint-config-next/core-web-vitals`, run by the shared lint hook after every edit.
- `import 'server-only'` in server modules. The build fails if client code imports them.

## Judgment

- **Read the installed version's docs first:** Next.js changes between majors (Middleware became Proxy in 16, `priority` on images became `preload`). Before writing routing, rendering, caching, image or proxy code, read the matching guide in `node_modules/next/dist/docs/` if the project has it, otherwise the docs for the installed version.
- **App Router only:** navigation comes from `next/navigation`. `next/router` belongs to the Pages Router; in an App Router project, ban it with `no-restricted-imports`.

- **Sparse client boundary:** components are server components. Add `"use client"` only to the smallest component that needs state, effects or browser APIs. If every page has to connect to client state, ask whether the client boundary is designed properly.
- **Server calls through `"use server"`:** the client calls the server only through server functions. Reads happen in server components. Server functions are for writes, because the client sends them one at a time. A route handler is allowed only for data the client must fetch itself, such as polling or anything that needs browser APIs.
- **Data access layer:** all reads and writes go through a server-only data layer that checks auth. Server actions and route handlers stay thin and call into it.
- **Actions are public endpoints:** anyone can call a server action, so each one checks its input and auth like an API route.
- **Composition keeps islands small:** a client component gets server-rendered content as `children` or props instead of importing it, so making one part interactive doesn't pull its surroundings into the client bundle.
- **Load late what isn't needed at first paint:** dialog contents, maps, lightboxes, chat widgets and anything shown only after an interaction load with `next/dynamic` or `React.lazy` inside `<Suspense>`.
- **Narrow providers:** no app-wide client provider with heavy dependencies. A component that only reads state (for example a tracking or attribution listener) renders nothing and sits next to `children`, not around them, so the root layout stays a server component.
- **Thin proxy:** the proxy only redirects, rewrites and runs cheap checks. It is never the only auth check.
