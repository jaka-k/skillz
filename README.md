```
███████╗██╗  ██╗██╗██╗     ██╗     ███████╗
██╔════╝██║ ██╔╝██║██║     ██║     ╚══███╔╝
███████╗█████╔╝ ██║██║     ██║       ███╔╝
╚════██║██╔═██╗ ██║██║     ██║      ███╔╝
███████║██║  ██╗██║███████╗███████╗███████╗
╚══════╝╚═╝  ╚═╝╚═╝╚══════╝╚══════╝╚══════╝
```

> [(Skillz) top rank, point blank, we vital](https://www.youtube.com/watch?v=8KgtGs1ny0k)

skillz installs a small software factory for Claude Code into any project. One command in the project root detects the stack and sets up the skills, the language rules and the hooks that run the static checks.

The goal is agents that write code the way good teams wrote it before agents. A developer opens the repo and finds each file where the conventions say it is. The next ticket lands as a small addition in an obvious place, because the structure was prepared for it. The code stays simple enough to read in one pass.

The factory works from a short list of design principles and the project's own goals. The agent makes the routine calls: patterns, contracts, when a change is done. It settles open questions with experiments. The human signs off what only a human can know: the domain model and the project goals. Before it starts, the agent says where it needs the human, and it stops when an unplanned decision comes up.

Tools catch mistakes before prose has to. A lint hook runs after every edit. When the agent ends a turn in which it changed files, every static check runs on the whole project; the agent gets one attempt to fix what fails, and whatever is left is shown to you before you stage anything. A pre-commit hook runs the same checks. There is no baseline: existing violations are fixed during setup. A mistake that repeats becomes a check that makes it impossible.

## Usage

```bash
npx jaka-k/skillz
```

Run it in the root of a project. It writes to `.claude/`:

- Three orchestrators (`/orchestrator`, `/ddd-orchestrator`, `/debug-orchestrator`) and the skills they call.
- One rule file per detected stack: Next.js, React, TypeScript, Go, Python or Kotlin. A rule's server section is installed only when that stack runs a server.
- Claude Code hooks in `.claude/hooks/`:
  - `lint`: formats and lints every file the agent edits.
  - `stop`: when the agent ends a turn in which it changed files, runs `check` and hands the failures back once; what is still failing after that is shown to you.
  - `doctor`: runs at every session start and tells the agent what the install still needs.

It also writes `.githooks/pre-commit` and sets `git config core.hooksPath .githooks`, unless the repo already has its own hook setup (Husky, `.git/hooks/pre-commit`), which it leaves alone and reports. Team installs with a `package.json` get a `prepare` script, so every clone switches the hook on. Skip it once with `git commit --no-verify`.

## The checks

`node .claude/hooks/check.mjs` is the one runner behind the Stop hook, the pre-commit hook and CI. It runs every check for the project's stacks on the whole project and exits 1 when one fails. Output longer than 60 lines goes to a log file named in the report.

| Stack | Checks |
|---|---|
| TypeScript | `lint`, `typecheck`, `format:check` and `lint:deps` scripts, or eslint and tsc from `node_modules` |
| Go | `gofmt -l`, `golangci-lint run ./...` (a pinned golangci-lint is installed into `$(go env GOPATH)/bin` when missing) |
| Python | `ruff format --check`, `ruff check`, and `lint-imports` when import-linter is configured (tools from `.venv/` first) |
| Kotlin | the Gradle ktlint plugin, or `ktlint` |

A check whose tool is not installed is reported as not run; `--strict` counts it as a failure, for CI. Project-specific checks, such as a Konsist module or an architecture test, go in `.claude/skillz.json`: `"checks": [{ "name": "konsist", "command": "./gradlew :quality:konsist:test", "fix": "..." }]`.

`lint:deps` runs dependency-cruiser. Import cycles fail in every TypeScript project. Module boundaries come from `package.json`: code outside a module imports only its entry points.

```json
"skillz": { "modules": ["components/*/*"], "entryPoints": ["index"] }
```

`*` is one folder. Without `entryPoints`, every file at a module root is public. `"modules": ["src/packages/*"]` fits a flat packages folder.

## Setup

For stacks with boilerplate tool configs (TypeScript so far), the installer also copies them to `.skillz/`. Run `/setup-validation` in Claude to wire them into the project's own configs: the agent adds the `extends` lines, removes duplicate rules, and proves each check fails when it should. With `--with-setup` the installer does the mechanical part itself (tsconfig `extends`, the ESLint import, missing `lint`, `typecheck` and `lint:deps` scripts) and leaves the agent the judgment: differing duplicates, fixing existing violations, and proving each rule bites.

It then offers to start Claude with `/project-goals` to write the project's goals.

Inside a Claude session, run it as `! npx jaka-k/skillz`. It skips the prompts and ends with a brief for the agent, which then asks you for what is missing: the project goals, how to prove a change works in this repo (`prove-it`), and the tool config wiring.

`npx jaka-k/skillz doctor` checks that the install is finished: goals and proof written, configs wired in, scripts present, the pre-commit hook switched on, a team install not git-ignored. It exits 1 while anything is open, so it also works in CI.

Running it again is safe. Files skillz wrote and nobody changed get updated. Files someone changed are listed, and you choose which to overwrite. `GOALS.md` and `PROOF.md` are never touched.

| Option | Effect |
|---|---|
| `-y`, `--yes` | Accept the detected stack and defaults |
| `--dry-run` | Show what would change, write nothing |
| `--personal` | Keep the install out of git |
| `--dir <path>` | Install into another directory |
| `--no-claude` | Skip the offer to start Claude |
| `--with-setup` | Also wire `.skillz/` into tsconfig, ESLint and the scripts |

## Developing

The factory lives in `base-factory/`. `npm test` runs the tests; the dependency-cruiser tests run the shipped config with the real tool from the dev dependencies.
