```
███████╗██╗  ██╗██╗██╗     ██╗     ███████╗
██╔════╝██║ ██╔╝██║██║     ██║     ╚══███╔╝
███████╗█████╔╝ ██║██║     ██║       ███╔╝
╚════██║██╔═██╗ ██║██║     ██║      ███╔╝
███████║██║  ██╗██║███████╗███████╗███████╗
╚══════╝╚═╝  ╚═╝╚═╝╚══════╝╚══════╝╚══════╝
```

> [(Skillz) top rank, point blank, we vital](https://www.youtube.com/watch?v=8KgtGs1ny0k)

skillz installs a small software factory for Claude Code into any project. One command in the project root detects the stack and sets up the skills, the language rules and a lint hook.

The goal is agents that write code the way good teams wrote it before agents. A developer opens the repo and finds each file where the conventions say it is. The next ticket lands as a small addition in an obvious place, because the structure was prepared for it. The code stays simple enough to read in one pass.

The factory works from a short list of design principles and the project's own goals. The agent makes the routine calls: patterns, contracts, when a change is done. It settles open questions with experiments. The human signs off what only a human can know: the domain model and the project goals. Before it starts, the agent says where it needs the human, and it stops when an unplanned decision comes up.

Tools catch mistakes before prose has to. A lint hook runs after every edit and sends the errors back to the agent. A mistake that repeats becomes a check that makes it impossible.

## Usage

```bash
npx jaka-k/skillz
```

Run it in the root of a project. It writes to `.claude/`:

- Three orchestrators (`/orchestrator`, `/ddd-orchestrator`, `/debug-orchestrator`) and the skills they call.
- One rule file per detected stack: Next.js, React, TypeScript, Go, Python or Kotlin. A rule's server section is installed only when that stack runs a server.
- Two hooks. The lint hook formats and lints every file the agent edits. The doctor hook runs at every session start and tells the agent what the install still needs.

For stacks with boilerplate tool configs (TypeScript so far), it also copies them to `.skillz/`. Run `/setup-validation` in Claude to wire them into the project's own configs: the agent adds the `extends` lines, removes duplicate rules, and proves each check fails when it should. With `--with-setup-validation` the installer does the mechanical part itself (tsconfig `extends`, the ESLint import, missing `lint` and `typecheck` scripts) and leaves the agent the judgment: differing duplicates, the baseline of existing violations, and proving each rule bites.

It then offers to start Claude with `/project-goals` to write the project's goals.

Inside a Claude session, run it as `! npx jaka-k/skillz`. It skips the prompts and ends with a brief for the agent, which then asks you for what is missing: the project goals, how to prove a change works in this repo (`prove-it`), and the tool config wiring.

`npx jaka-k/skillz doctor` checks that the install is finished: goals and proof written, configs wired in, scripts present, a team install not git-ignored. It exits 1 while anything is open, so it also works in CI.

Running it again is safe. Files skillz wrote and nobody changed get updated. Files someone changed are listed, and you choose which to overwrite. `GOALS.md` and `PROOF.md` are never touched.

| Option | Effect |
|---|---|
| `-y`, `--yes` | Accept the detected stack and defaults |
| `--dry-run` | Show what would change, write nothing |
| `--personal` | Keep the install out of git |
| `--dir <path>` | Install into another directory |
| `--no-claude` | Skip the offer to start Claude |
| `--with-setup-validation` | Also wire `.skillz/` into tsconfig, ESLint and the scripts |

## Developing

The factory lives in `base-factory/`, copied from `skill-orchestrator/base-factory`, where it is developed. `npm test` runs the tests.
