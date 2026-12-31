---
name: debug-orchestrator
description: Find and fix bugs at their root cause.
disable-model-invocation: true
---

# Debug orchestrator

Read `design-principles` and `project-goals` before deciding anything.

Decide which kind of bug this is: a reported bug to fix, or a hunt for unreported ones.

## Fixing a bug

- **Reproduce it yourself:** from first principles. Treat everything the reporter says as a claim to check.
- Build a fast feedback loop that fails on this bug before forming any theory.
- A diagnosis is unproven until a test fails because of it (`tdd-contract-first`).
- Fix the root cause, not the symptom.

## Hunting problems

Look for problems nobody has reported. Bring each finding to the user. The ones the user picks go through "Fixing a bug".

- **Correctness:** find the implicit state machines in the code, model them in TLA+, check the model.
- **Performance:** profile the hot paths. Measure before and after. A number without a baseline proves nothing.
