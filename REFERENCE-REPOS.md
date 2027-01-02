# Reference repos: exploration notes

Research notes from a chat exploration (late 2026). Not shipped: `package.json#files` only publishes `bin`, `src` and `base-factory`. Each point is numbered so we can go through them one by one and decide what, if anything, lands in the skills.

**Source caveat:** these are research claims, not things verified in this repo. Some repos were only seen through search snippets or mirrors because GitHub rate-limited the fetches. Those are marked *(unverified)*. Dates and version numbers should be checked before they go into a rule.

## Selection bar

- **S1. Shallow depth:** most public modules are reachable in three path segments or fewer.
- **S2. Explicit export surface:** a file a machine can read says what is public: `package.json#exports`, `deno.json#exports`, `__init__.py` with `__all__`, a module's `api/` dump.
- **S3. Self-contained modules:** a module's folder holds its logic, types and tests.
- **S4. Enforced boundaries:** a lint rule, workspace boundary, compiler rule or test fails when a boundary is crossed. A convention written in a README doesn't count.
- **S5. Structure over prose:** the ETH Zurich AGENTS.md study found that context files tend to lower task success and raise inference cost by over 20%. Prose overviews of the codebase didn't help agents find files faster, because agents read the code. Repos that encode navigation in their layout rank above repos that explain it in prose.

Rounds 1 and 2 ranked on S1 to S3. Round 3, after the pushback that round 1 only found the popular, old answers, made S4 the main bar: the boundary must be checked by a step the agent can run.

## Patterns that recur

- **P1. Depth of three or less for public modules.** `src/middleware/cors/index.ts`, `path/mod.ts`, `lib/http.js`, `features/auth/index.ts`. An agent guesses the path right the first time.
- **P2. The export map is the architecture diagram.** Hono's `exports`, std's `deno.json`, barrel `index.ts` files, shadcn's registry JSON.
- **P3. Siblings, not descendants.** New capability is a new peer folder, never a deeper layer. A wide tree is cheap for agents; a deep one is expensive.
- **P4. One dependency direction, enforced loudly:** ESLint zones, workspace boundaries, Go's `internal/`, Gradle scopes.
- **P5. Tests and types live with the module.** One folder read gives implementation, contract and verification.

What round 3 added (seen in the 2025–26 repos, missing from the older references):

- **P6. A contract file a machine checks:** `architecture.yaml`, `.arch-lint.yaml`, `.importlinter`, `tach.toml`, `@ApplicationModule(allowedDependencies=...)`, a Konsist test module. The dependency direction is data, not prose.
- **P7. A baseline that only shrinks:** existing violations are recorded by rule and package, and the list may only get shorter. This is how enforcement is adopted in a repo that already has debt.
- **P8. A named public surface per module:** `contract.py`, `api.py` + `events.py`, `models/queries/events` packages, `core/port/in` + `out`, `feature:x:api`. The agent reads one small file to learn what it may use.
- **P9. Agent files point at the checks instead of restating them:** Warden's AGENTS.md links to `architecture.yaml` and lists rule IDs. Meshtastic's AGENTS.md has an executable twin in `:core:konsist`.

## TypeScript / JavaScript / Next.js

- **T1. nodejs/nodejs.org**, the reference for a content-heavy Next.js app. A real app, not a framework or template.
  - A pnpm monorepo with two flat tiers. The app is `apps/site/`. The shared packages are few and single-purpose: `ui-components` (Storybook), `i18n`, `rehype-shiki`, `remark-lint`. There is also a `platforms/` tier (cloudflare, vercel). The only allowed direction is apps → packages.
  - One placement rule: generic UI goes in `packages/ui-components/`, site-specific UI goes in `apps/site/components/`. Publishing `ui-components` to npm makes it a real boundary.
  - `apps/site` top level is a flat list of concerns: `components/`, `layouts/`, `hooks/`, `types/`, `providers/`, `next-data/`, `scripts/`. No `src/`, no `lib/`, no `utils/`.
  - Component folder contract: `ComponentName/index.tsx`, `index.module.css`, `index.stories.tsx`, `tests/index.test.mjs`. A hook used only by one component lives in its folder; shared hooks go in the root `hooks/`. Components are grouped by the domain where they're used (`components/Article`), not by type.
  - Config split into named files: `next.config.mjs`, `next.constants.mjs`, `next.dynamic.mjs`, `next.data.mjs`, `next.rewrites.mjs`, `navigation.json`.
  - Content is Markdown/MDX in `pages/en/`, with translations in parallel `pages/{locale}/` folders. Pages bind to code only through a `layout:` field in frontmatter. The file tree is the sitemap.
  - Generates `llms.txt` and has no AGENTS.md or CLAUDE.md.
  - Late-2026 PRs: per-scope tsconfigs (`tsconfig.src.json` for production code only) and `publint` on the shared package.
  - Weak spots: nothing enforces boundaries inside `apps/site` (no eslint-plugin-boundaries or dependency-cruiser), and the `layout:` binding is a string lookup, so a typo fails at build time, not at type-check.
  - *(partly unverified: read through the Collaborator Guide on a mirror, which still describes parts of the Pages Router era.)*
- **T2. honojs/hono**, the reference for a library's export surface. `package.json#exports` lists 150+ entry points and the disk layout mirrors it one-to-one (`hono/cors` → `src/middleware/cors/index.ts`, test alongside). Tiny core, with middleware, helpers and adapters as siblings. Adapters translate the runtime and don't reimplement the core. Dependencies point adapters → core and middleware → core, never sideways.
- **T3. denoland/std**, a flat monorepo where directory = package = publish unit. Each top-level folder has its own `deno.json` exports and `mod.ts`, and is versioned on its own. `_`-prefixed files are private and left out of exports. No `src/`, no shared `internal/`.
- **T4. shadcn-ui/ui**, self-contained components as the unit. One flat file per component in `components/ui/`, imports visible at the top. The registry JSON is a machine-readable manifest of each component's files and dependencies.
- **T5. vercel/ai, `tools/konsistent-provider`**: a checker that validates 20+ provider packages against the spec. *(round 3 summary only, no detail captured.)*
- **T6. n8n, `packages/testing/janitor`**: a package whose only job is enforcing the architecture. *(round 3 summary only.)*
- **T7. Nx `@nx/enforce-module-boundaries` / eslint-plugin-boundaries in CI**, named as the kind of enforcement the remaining slots should go to. No specific repo chosen.
- **T8. vercel/next-forge**: a Turborepo template with packages split by responsibility (`@repo/design-system`, `@repo/database`, `@repo/auth`, `@repo/email`). A package name that says what it's responsible for lets a model pick the folder from the task description alone.
- **T9. vercel/next.js**: copy the flat `packages/` top level and the numbered docs tree (`01-app/01-getting-started/`, so `ls` is the table of contents). Don't copy `packages/next/src/`, which is deep framework runtime.
- **T10. nodejs/node**: the `lib/` vs `lib/internal/` split. Each file directly under `lib/` is a public module named after its `require()` specifier. `lib/internal/` is unreachable from user code. The public surface never nests.
- **T11. IgniteUI/ai-repo-structure**: a meta-reference for where AGENTS.md, CLAUDE.md, skills, hooks and agent configs go. Use it as a thin layer and keep it to commands and non-obvious constraints.
- **Demoted to "layout reference only" in round 3** (no enforcement): alan2207/bulletproof-react (even though it has `import/no-restricted-paths` zones and the `shared → features → app` direction), the Next.js framework repo, Cal.com, Dub.

## Go

- **G1. golang/go `src/` and golang.org/x**: the canonical flat layout. No `pkg/`. Grouping folders (`crypto`, `encoding`) carry no coupling. Import path = file path = API name.
- **G2. `go/build/deps_test.go`** in the standard library: a machine-checked dependency lattice for the whole standard library, with the comment "DO NOT CHANGE THIS DATA TO FIX BUILDS." *(round 3 summary.)*
- **G3. Tailscale `depaware.txt`**: a committed dependency manifest per binary. CI fails when it drifts. *(round 3 summary.)*
- **G4. ethosagent/warden**, described as the most complete example in any language.
  - The rules used to live only in AGENTS.md. Because agents write much of the code, the rules became checks in `scripts/check.sh` that fail with a clear fix.
  - `architecture.yaml` holds layering (L1–L8), security (S1–S5), zones (Z1–Z4), proxy/MCP (X1–X9) and check hygiene (C1–C4). The `internal/archtest` stage checks every package.
  - `architecture.baseline.yaml` lists existing violations by rule ID and package. The baseline may only shrink.
  - `go run ./cmd/archgen` generates `.golangci.arch.yml` from `architecture.yaml`: one source of truth, two enforcers.
  - Layout: `cmd/proxy/main.go` only wires dependencies and starts. `internal/<domain>/` holds each package's interface, implementations and `_test.go` together. "Do not add `pkg/` speculatively."
  - Every new package needs exactly one class and a zone in `architecture.yaml`. Every new third-party module needs a manifest entry. New HTTP routes go in `routes.go`.
- **G5. TheFellow/go-modular-monolith**: seven bounded contexts. Each domain root has public `models`, `queries` and `events` packages (the cross-domain contracts) plus `internal/`. `app/app.go` is the composition root, with `domains/<domain>/` and `kernel/` for shared value types. `architecture/` holds executable assertions; `go tool arch-lint` runs in the dev loop. Three UIs (CLI, Bubble Tea, Fyne) prove the domains don't leak presentation.
- **G6. hvthai8386/go-modular-monolith-template** (2026): "The dependency rule is enforced by the linter, not by convention." Each `internal/<module>/` has `module.go` (wiring), `core/domain/`, `core/port/in/` (+ `inmock/`), `core/port/out/` (+ `outmock/`), `core/usecase/`, `adapter/in/grpc/`, `adapter/out/postgres/`. depguard in golangci-lint rejects any import in a module's core that isn't the standard library or that module's own core. Each new core must be added to the depguard allow list. Protobuf in `api/` is the contract, with generated code committed. Deeper (five levels inside a module), but every module has the same shape.
- **G7. go-chi/chi**: core router under 1000 lines, with optional sibling subpackages (`middleware`, `render`, `docgen`). Each middleware is one file with the standard `func(http.Handler) http.Handler` signature.
- **G8. benbjohnson/wtf** ("Standard Package Layout"): the root package holds domain types, subpackages are grouped by dependency (`wtf/sqlite`, `wtf/http`), `cmd/wtfd` wires them. Round 3 calls the repo superseded: G5 keeps the idea and adds lint enforcement.
- **G9. go.dev/doc/modules/layout**, the official guidance: a top-level `internal/` for shared packages, server logic in `internal/`. It warns that golang-standards/project-layout is not an official standard. Russ Cox: most Go packages don't use `pkg/`, and that template is too complex.
- **G10. MouXiaoJun/gomodulith** (honourable mention): a Spring-Modulith-style toolkit for Go. It generates `.gomodulith/architecture.md` as a contract for agents, plus event rules.
- **Avoid:** `pkg/`, `src/`, `utils/`, layer folders, empty scaffold folders.

## Kotlin

- **K1. Thunderbird Android**, the best current example. ADR 0007 fixes the tiers. Module names are a contract (`feature:x:api` / `impl` / `internal` / `testing`). As of November 2026 the ADR rules are being turned into a `:quality:konsist` test module with a baseline per rule. *(round 3 summary.)*
- **K2. meshtastic/Meshtastic-Android**: `:core:konsist` holds no production code, only Konsist tests that scan every module from disk (`Konsist.scopeFromProject()`) and assert the boundary rules written in AGENTS.md. AGENTS.md is the human statement; the test module is its executable twin.
- **K3. tractat-us/kuilt**: 30+ KMP modules in a hub-and-spoke graph around `kuilt-core`. Nothing points back into the core. One Gradle module per capability (`kuilt-raft`, `kuilt-crdt`, `kuilt-websocket`), each with a one-line description in the README. Ships AGENTS.md, CLAUDE.md, `.claude/` and a generated `llms.txt`. An open issue specs invariants per module. Detail worth stealing: `strict = true` on every Konsist assertion, because by default an assertion passes on an empty list, so a renamed module becomes a permanent green.
- **K4. maskaravivek/springmonolith** (JetBrains reference, Feb 2026): Spring Modulith 2.x in Kotlin. Modules are direct subpackages of the base package; `module.internal` is private. `@ApplicationModule(allowedDependencies = [...])` declares the contract. `ApplicationModules.of(...).verify()` (backed by ArchUnit) runs in tests and, new in 2.0, at startup. No extra folder structure.
- **K5. android/nowinandroid**: the canonical module graph. `feature:*` depends only on `core:*`, never on another feature. `core:*` depends only on `core:*`. Convention plugins in `build-logic/` keep each `build.gradle.kts` to about ten lines, so that file is the module's full dependency list. Features exchange IDs and load data from shared data modules. Round 3: still the canonical graph, but no architecture-test module and no agent files.
- **K6. Kotlin/kotlinx.coroutines**: hub and spokes, directory name = Maven artifact. Each module has an `api/` folder of binary-compatibility dumps (`.api` files listing every public symbol). CI fails when the dump drifts.
- **K7. ktorio/ktor**: one Gradle module per plugin (`ktor-server-cors`, `ktor-client-cio`). Nothing is installed by default. A wide tree, not a deep one.
- **K8. JetBrains' new KMP default structure (2026)**: separates the shared library from each platform's entry-point module, instead of one `composeApp` module doing both.
- **K9. Konsist 1.0.0-beta.1** added `doesNotDependOn` and cut memory use. **Konture** combines the Gradle build graph with AST analysis, so module-graph rules and source rules live in one test.
- **K10. numq/flip** (2026 KMP template with Konsist tests, "rules over conventions") and **CinqueIzumi/Rhaydus-Foundation** (ships its Konsist guardrails as a published dependency, together with Claude Code assets). Honourable mentions.
- **General:** `implementation` by default, not `api`. `explicitApi()` or `.api` dumps make the public surface a file. Avoid deep `com/company/project/...` folders; Kotlin doesn't require folders to match packages.

## Python

- **Y1. PostHog `products/`** migration: `tach.toml` declares `interfaces = ["products.<name>.backend.facade"]`, so each product's facade is its only public entry. *(round 3 summary.)*
- **Y2. Home Assistant**: 2,000+ self-contained integration folders, each with a `manifest.json`. `hassfest` validates them, plus numbered custom pylint rules. *(round 3 summary.)*
- **Y3. The `api.py` / `events.py` / `internal/` module shape** (a modular-monolith write-up with a repo, credited to kate_steele, dated Nov 2026 in the research, date unchecked): each module exposes a facade (`api.py`) and event schemas (`events.py`); everything else lives in `internal/`. import-linter contracts: a layers contract inside each module (api → internal → events) and one `protected` contract per module (`protected_modules = saas.accounts.internal`).
- **Y4. mo-100/modular-monolith-fastapi-example**: `contract.py` is a module's only public surface (a Protocol plus its types), and it must not import SQLAlchemy or FastAPI. No `core/` package; `shared/` holds only events, the bus and lifecycle protocols. Direct calls go through the protocol; everything else goes through in-process events. `tests/test_architecture.py` scans imports with the AST and inspects SQLAlchemy metadata, so foreign keys across schemas fail. Also `test_module_removal` and `test_remote_adapter`: a module can be deleted, or swapped for an HTTP client, without touching its consumers.
- **Y5. python-polylith (DavidVujic)** + Polylith-Python-Template: two flat folders (`components/`, `bases/`) of small bricks combined into deployable projects. Interfaces are explicit per brick. `poly deps` validates interfaces and finds cycles. The maintainer ships agent skills for the tool, including a migration skill. uv workspaces instead of a `pyproject.toml` per component. *(template unverified: rate-limited.)*
- **Y6. encode/starlette**: a flat package of about 37 files. One concept per file (`routing.py`, `requests.py`, `responses.py`); the only subpackage is `middleware/`, one middleware per file. Public import paths map 1:1 onto files.
- **Y7. fastapi/fastapi**: `__init__.py` re-exports the small public surface; private compatibility code lives in `_compat/`. Python's version of Node's `lib/` vs `lib/internal/`.
- **Y8. Netflix/dispatch + zhanymkanov/fastapi-best-practices**: a folder per domain under `src/`, with the same file names in each (`router.py`, `schemas.py`, `models.py`, `service.py`, `dependencies.py`, `constants.py`, `config.py`). Depth capped at `src/<domain>/<file>.py`. Round 3 says it's superseded by Y3: good naming, but no public/private split and no enforcement.
- **Y9. import-linter:** `protected` contracts arrived in 2.5 (September 2025) and `acyclic_siblings` in 2.6 (November 2025). `protected` is the piece that was missing: a module can say "only I may import my `internal/`." Kraken Technologies' EuroPython talk is the evidence it holds up in a large monolith.
- **Y10. deadislove/fastapi-modular-monolith-template** (Oct 2026): module boundaries and "no joins across modules" enforced by import-linter in CI. *(unverified.)*
- **Y11. PyPA `src/` layout + `__all__`**: the `src/` layout makes tests run against the installed package. `__all__` declares what's public. PEP 843 (proposed) would add an `export` statement for re-exports.
- **Avoid:** `routers/ models/ schemas/ services/` as top-level layer folders, `utils.py` grab-bags, a flat layout for libraries.

## Comparison across languages

| | Go | Kotlin | Python | TypeScript |
|---|---|---|---|---|
| Built-in boundary | `internal/` (compiler), import cycles rejected | Gradle `implementation`, `internal` modifier | none: `_` prefix and `__all__` by convention | `package.json#exports` |
| Checker | depguard, arch tests, `deps_test.go` style | Konsist, Spring Modulith `verify()`, `.api` dumps | import-linter, tach, AST tests | dependency-cruiser, eslint-plugin-boundaries, Nx |
| Best reference | Warden, TheFellow, stdlib | Thunderbird, Meshtastic, kuilt | PostHog, Home Assistant, Y3 shape, mo-100 | nodejs.org, Hono |
| Avoid | `pkg/`, `utils/`, layer folders | deep `com/...` folders, `api()` leaks, one giant `:app` | layer folders, `utils.py` | deep framework-style `src/` trees |
