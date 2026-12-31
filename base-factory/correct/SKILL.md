---
name: correct
description: Make a mistake agents keep repeating impossible to repeat.
---

# Correct

Assume the next agent sees only the files it opened, copies the nearest example and takes the shortest path that compiles.

## Find

- A mistake counts once it has happened twice.
- Look in recent commits, reverts, review comments and the user's corrections.

## Fix at the highest level that works

1. Architecture: one owner per piece of state, one supported way per task. Delete the old way an agent would copy.
2. Types: the wrong state can't be written.
3. Lint or check: its error names the fix. If the pattern is already common, fail only when a change adds more.
4. Test the behaviour.
5. Docs last, only for judgment calls. Nothing fails when an agent skips them.

## Prove

- Each new check fails on a real past mistake.
