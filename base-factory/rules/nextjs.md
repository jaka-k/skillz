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

- **Sparse client boundary:** components are server components. Add `"use client"` only to the smallest component that needs state, effects or browser APIs. If every page has to connect to client state, ask whether the client boundary is designed properly.
- **Server calls through `"use server"`:** the client calls the server only through server functions. Reads happen in server components. Server functions are for writes, because the client sends them one at a time. A route handler is allowed only for data the client must fetch itself, such as polling or anything that needs browser APIs.
- **Data access layer:** all reads and writes go through a server-only data layer that checks auth. Server actions and route handlers stay thin and call into it.
- **Actions are public endpoints:** anyone can call a server action, so each one checks its input and auth like an API route.
- **Thin proxy:** the proxy only redirects, rewrites and runs cheap checks. It is never the only auth check.
