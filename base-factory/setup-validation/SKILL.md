---
name: setup-validation
description: Wire the skillz configs in `.skillz/` into this project's tools, so the checks the language rules promise actually run.
disable-model-invocation: true
---

# Setup validation

The installer copied my boilerplate configs into `.skillz/`. With `--with-setup-validation` it has already done the mechanical wiring (tsconfig `extends`, the ESLint import, scripts); check what it did and continue with the steps it left. They do nothing until the project's own configs point at them. Wire them in, one stack at a time.

## Steps

1. Read `.claude/skillz.json` for the installed stacks and the sharing mode. Read the stack file next to this skill for each stack (for example `typescript.md`). Stacks without a file have nothing to wire yet.
2. **Team or personal:** in a personal install, `.skillz/` is gitignored. Wiring it into a tracked config breaks the build for everyone else. Ask the user before touching any tracked config.
3. **Wire in:** connect each `.skillz/` file the way its stack file says: an `extends` line, a spread or an import. Never edit a `.skillz/` file: re-installs overwrite it. Project settings go in the project's own config.
4. **Duplicates:** when the project config sets the same rule or option as `.skillz/`:
   - Same setting: remove the project's copy.
   - Different setting: show the user both and ask which one wins. Never decide it silently.
5. **Dependencies:** install what the stack file lists, with the project's package manager.
6. **Existing violations:** run every check on the whole project. If the code already breaks a rule, show the user the count and where, then fix them all. There is no baseline: setup is finished only when every check passes. Never weaken a rule to make the code pass.
7. **Prove it bites:** for each rule, break it once in a scratch change, watch the check fail with the expected message, then undo the change.
8. Report what was wired, what was removed as a duplicate, what the user decided, and the violations fixed.
9. Remove `setup-validation` from `pending` in `.claude/skillz.json`. `node .claude/hooks/doctor.mjs` should now report no open tool-config items.
