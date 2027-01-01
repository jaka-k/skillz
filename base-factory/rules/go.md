---
paths:
  - "**/*.go"
---

# Go

## Enforced by

- `golangci-lint`, run by the shared lint hook after every edit.
- The compiler: `internal/` hides packages from other modules, and an import cycle fails the build.
- `depguard` in golangci-lint stops the domain from importing infrastructure.

## Judgment

- **Package by domain:** name packages after what they provide (`billing`, `postgres`, `httpapi`), never `models`, `services` or `utils`. Start flat and split when a concept appears.
- **Hexagonal, scaled down:** dependencies point inward. The domain imports nothing from infrastructure. Adapters at the edge import the domain.
- **The consumer owns the interface:** accept interfaces, return structs. The package that needs an abstraction declares a one- or two-method interface itself.
- **Composition, not inheritance:** the part that varies is an interface field or a function value. Embedding only promotes a small method set and never imitates a class hierarchy.
- **Explicit wiring:** dependencies come in through constructors and are wired by hand in `run()`. No package globals, no `init()` side effects, no DI container. A long argument list means the component does too much.
- **Errors are values:** wrap with `%w`, check with `errors.Is` and `errors.As`, and handle them where they happen.
- **Pattern test:** before porting a pattern from another language, ask what problem it solved there and whether Go has that problem.

## Servers

- **Thin HTTP layer:** `NewServer(deps...)` returns an `http.Handler`, with all routes in one `routes.go`. Handlers are functions that return an `http.Handler` and close over their dependencies. Middleware is `func(http.Handler) http.Handler`.
- **Edge only:** decode, validate and encode in the handler. Domain code never sees `*http.Request`.
