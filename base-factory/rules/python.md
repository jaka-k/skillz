---
paths:
  - "**/*.py"
---

# Python

## Enforced by

- `ruff format` formats every edited file, then `ruff check` lints it. Both run in the shared lint hook.

## Judgment

- **Layered:** routers → services → repositories. Routers only delegate. Services hold the business logic. Repositories hold the queries.
- **Typed boundaries:** requests and responses are Pydantic models, never raw dicts.

## Servers

- **Auth through a dependency:** endpoints get the user from the auth dependency, `Depends(...)`.
- **No ad-hoc `HTTPException`** in routers or services. Raise a typed subclass of the app error instead.
