# Notes

Things to build later. Not loaded by any skill.

## End goal

- A JS script, run with `npx jaka-k/skillz`, installs this base factory into a project.
- The project goals skill is filled in on the spot during install. Everything else in the base is general; the goals are specific to the project.
- Decided 2026-12-31: Claude asks the goal questions, not the install script. Claude can read the repo first and propose goals. `project-goals` already says: if `GOALS.md` is missing or empty, fill it with the user before any other work.
- The install script ends by starting Claude with `/project-goals`, so the goals are filled in on the spot. The empty-file rule is the backup.

## Eval the principles and goals

- From Lauren Tan's post (2026-12-28): once principles and goals are fleshed out, eval them, and models become capable of deciding on your behalf.
- An eval checks that `design-principles` and `project-goals` lead the model to the decisions the user would make. This is what tells the user when fewer checkpoints are safe.

## Show me your work (parked)

- Lauren Tan's `show-me-your-work`: an append-only decision log (what, why, evidence, result), audited against the transcript and reviewed by another model before handing back.
- Useful once the factory runs long or unattended. Parked because her 2026-12-28 post moves away from procedural skills; revisit if full-auto runs need a trail the user can review.

## Language and framework layer

- Stubs exist: `rules/<language>.md` (path-scoped rules, loaded when Claude reads or edits a matching file) and `hooks/lint.mjs` with `hooks/settings.json` (the installer copies them into the project's `.claude/`).
- Each rule file: "Enforced by" (lint and tools) first, "Judgment" (what no tool can check) last.
- To fill: the rules themselves; dependency-cruiser for TypeScript; a pre-commit backstop for all languages (Matt Pocock's `setup-pre-commit`); duplicate and dead-code checks (for example `jscpd`, `knip`).

## Validation layer: boundary checks (Go first)

- `go.md` claims `depguard` enforces the domain boundary, but the install ships no `.golangci.yml`. Close that gap here.
- Scripts in skillz do it. The install copies `boundaries.mjs` into `.claude/hooks/`, and hooks run it for the agent.
- The script splits packages by their imports: a package that imports infrastructure (`database/sql`, `pgx`, `net/http`, Redis, cloud SDKs) is an adapter, anything else is domain. It writes a `depguard` rule so domain packages never import infrastructure or adapter packages.
- Session start: if there is no `depguard` config, generate it from the current code. Existing violations are fixed before the rule goes live (no baseline, decided 2027-01-02). Show the user the first split, because it sets every later rule.
- Every edit: the existing lint hook already runs `golangci-lint`, so `depguard` runs once the config exists.
- New package: classify it by its imports. A new adapter needs the user's approval, or an agent escapes the rule by importing `pgx` into new domain code.
- Merge into an existing `.golangci.yml`, never overwrite it silently.
- The same pattern later covers Kotlin and TypeScript (dependency-cruiser).
- Configs: extend pattern. The installer copies `configs/<stack>/` into the project's `.skillz/`, and the `setup-validation` skill has the agent wire them in, remove duplicates and prove each rule bites. TypeScript is done and tested end to end (2027-01-01). Still to do: Go (`depguard`), Python (`ruff.skillz.toml`), Kotlin (layer checks), React and Next.js ESLint presets.
- Decided 2027-01-02: no baseline anywhere. Setup fixes every existing violation; a new check lands with every existing case fixed. Checks run on a pre-commit hook (my setup is less autonomous than Lauren's CI-as-gate). Built: `check.mjs` (one runner for every trigger; installs a pinned golangci-lint when missing) and `stop.mjs` (Stop hook: runs the checks when the agent changed files in the turn, one fix attempt, then reports what is left to the user). Also built: `.githooks/pre-commit` (calls `check.mjs`); the installer sets `core.hooksPath` unless another hook setup (Husky, `.git/hooks/pre-commit`) is there, adds a `prepare` script in team installs with `package.json`, and doctor reports a hook git won't run. Also built: `lint:deps` for every TypeScript project (cycles everywhere; modules and entry points from `package.json` `skillz.modules` / `skillz.entryPoints`, tested against real dependency-cruiser). The hook is a committed `.githooks/pre-commit` with `git config core.hooksPath .githooks`. The agent may use `--no-verify`. For human in the loop, the checks run before staging, so the user reviews a clean diff.
- Go dev loop: hot reloading with Air (`air-verse/air`), so the running server rebuilds after every edit.

## Debug orchestrator: parked lines

Proposed on 2026-12-31 and left out to keep the skill short. Not yet agreed:

- **Grounded in reality:** confirm the bug happens in the real system, through logs, observability or a real request.
- **Green tests are counter-evidence:** if passing tests cover the broken path, explain why before trusting the diagnosis.
- **Read the whole method:** when a claim rests on library or framework code, read the full method body, not a search snippet. Sibling methods are different methods.
- **Look for the same cause elsewhere** in the code you touch.
- Also considered: check the history (when did it start, git bisect), attack the premise after two failed fixes, the breakpoint walkthrough from `../VALIDATION.md`.

## Global CLAUDE.md vs the skills

- The failing-test rules in `~/.claude/CLAUDE.md` overlap with `debug-orchestrator` and `tdd-contract-first`. Published skills can't rely on the global file. Decide: keep the rules in both places, or remove them from the global file and let the skills own them.

## Security advisories (possible later skill)

- From Mitchell Hashimoto: when a security advisory comes in, judge its severity, decide whether it needs a CVE, and test on a variety of systems. A different flow from debugging. It could also become a third technique under "Hunting problems".

## Recognising signed-off domain code

- `ddd-orchestrator` says signed-off domain code changes only with the user's sign-off. An agent can only follow that if it can tell which code is domain code.
- With no separate artifact, this needs a structural convention, such as a `domain/` folder per bounded context. Decide it together with the reference repos and the structure rule.

## From the first real install (EUROGO, 2027-01-01)

Done in this round: promise, condition and type-import rules; setup-validation notes on committing `.skillz/`, `no-restricted-imports`, ESLint ignoring `.gitignore`, the ESLint 10 peer check and `next typegen`; Next.js and React judgment rules; optional orphan and dev-dependency rules for dependency-cruiser. Still to build:

- **Tailwind stack.** Detect `tailwindcss` in `package.json` and install a `tailwind.md` rule: `@import "tailwindcss" source(none)` plus explicit `@source` folders (automatic detection scans every tracked file, docs and data included), theme namespaces reset with `initial` so only design tokens exist, no `@theme static`, literal class names, no runtime class-merging in client code. A CI check on the built CSS size.
- **Component-folder layouts in dependency-cruiser.** Done 2027-01-02: `skillz.modules` takes a list of globs (`components/*/*`) and `skillz.entryPoints` restricts the public files (`["index"]`). EUROGO can drop its own `.dependency-cruiser.cjs`.
- **An import-boundaries preset for Next.js.** `no-restricted-imports` with banned packages (`next/router`, `moment`, whole `lodash`), no parent-relative imports when path aliases exist, no barrel imports of a component library. Shipped as a function that takes the project's lists, so the non-merging problem is handled once.
- **knip** for unused files, exports and dependencies (already in the list above); it matters more with agents writing code.
- **Prettier preferences.** The hook formats with Prettier's defaults when the project has no config. Ask the user once during setup (trailing commas, quotes, width) and write `.prettierrc.json`, since defaults like trailing commas are often not what the user wants.

## Setup that can't be forgotten (built 2027-01-01)

- `npx jaka-k/skillz doctor` and a SessionStart hook (`.claude/hooks/doctor.mjs --hook`) report what the install still needs: GOALS.md, PROOF.md, tsconfig `extends`, the ESLint import, `lint`/`typecheck` scripts, a team install that is git-ignored, and `setup-validation` while it is in `pending` in `.claude/skillz.json`. Why: in the first real install the brief told the agent to run setup-validation, the agent did the goals first and the tsconfig step was forgotten for hours.
- `--with-setup-validation` does the mechanical wiring in the installer (tsconfig `extends`, ESLint import and spread, missing scripts). It never rewrites a tsconfig with comments and leaves unknown ESLint config shapes to the agent. Judgment stays in the skill: differing duplicates, the baseline, proving each rule bites.
- Next: a Kotlin/Go/Python version of the doctor checks once those stacks ship configs; doctor in CI (`npx jaka-k/skillz doctor` as a job).

## Commit skill (to build)

- A `commit` skill: how commits are made in my projects. Small commits, one concern each; conventional prefixes (`feat`, `fix`, `build`, `chore`, `docs`, `refactor`, `test`); a subject that says what changed and a body that says why; commits grouped by concern, not by file.
- Before committing: check what is staged (files staged earlier by a `git mv` slip into the next commit), run lint, typecheck and tests, and make sure each commit builds on its own.
- Never commit secrets, local settings (`settings.local.json`) or files the project keeps out of git on purpose; never push or open a PR without the user asking.
- Unpushed history may be rewritten to fix a commit (wrong file in the wrong commit); pushed history is never rewritten.
- The `unslop` skill applies to commit messages.

