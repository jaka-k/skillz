---
name: review
description: Review a change in two separate passes, over-engineering and rigour. Use after building, before handing back.
---

# Review

Run two reviewers as separate subagents, each with a fresh context. Neither wrote the code.
Both reviewers check the change against `design-principles`.

## Over-engineering

- Flag code that is more complex than the change needs, and code that is too thin to hold up.
- Flag abstractions or parameters the change doesn't need yet.
- Flag defensive code for cases that can't happen.
- Flag duplicated code, and existing code the change should have reused.

## Rigour

- Find bugs, security holes and edge cases that can happen. Show the real input or data that reaches each one.
- Check that the change does what was asked, nothing more and nothing less.

## Blast radius

Only when the orchestrator produced everything without checkpoints. A third reviewer:

- Find what the change breaks beyond the diff, where grep stops: library source, wire formats, database columns, feature flags, code a few hops away.
- Find the one fact the change is safe because of. Prove it by running real code, or mark it unproven.

## Report

- Each finding: what, where (`file:line`), how likely, how bad, and a fix.
- Say how sure each finding is: you said so, you pointed at the line, you walked through it, you ran it, you reproduced it in the app.
- List what you checked and cleared separately. Cleared items need no code.
- Report the reviews side by side, each as written. The orchestrator decides which findings to act on.

---

The blast-radius pass and the how-sure ladder are adapted from Lauren Tan's `blast-radius` skill in pstack (`cursor/plugins`), MIT License, Copyright (c) 2026 Lauren Tan.
