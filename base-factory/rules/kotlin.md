---
paths:
  - "**/*.{kt,kts}"
---

# Kotlin

## Enforced by

- `ktlint`, run by the shared lint hook after every edit.
- Gradle modules: the core module has no database or web dependencies, so the build fails if business logic imports them.

## Judgment

- **Layered:** controllers → services → repositories. Controllers only delegate. Services hold the business logic. Repositories hold the queries.
- **Logic-first core:** services, domain models and repository interfaces live in a core module. The server module is only delivery: routes, config and wiring.
- **Hexagonal only at the edges:** adapters only where the app touches other systems, such as the database, other services, email or payments. Inside, plain layers.
- **Models and repositories grouped:** each model sits with its repository.

## Servers

- **One base exception:** every error extends one app exception with an error code. In dev, the response shows the code and details. In prod, it shows a polished message.
- **Outgoing calls through shared clients:** one public and one internal HTTP client, both with tracing and serialization set up.
