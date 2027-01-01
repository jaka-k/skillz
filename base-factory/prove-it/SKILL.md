---
name: prove-it
description: Prove a change works in the running app before calling it done. Read after building, before reporting work as finished.
---

# Prove it

Static checks prove the code is well-formed. This proves it works. The steps for this repo are in `PROOF.md` next to this skill.

## If PROOF.md is missing or empty

Fill it with the user before proving anything:
- Read the repo first: Makefile, package scripts, compose files, CI, deploy config, READMEs. Propose each step. The user confirms or corrects it.
- Cover: how to run the app locally; how to reach a real environment, such as a preview deploy or a dev domain; how to exercise a change (requests, a browser, logs, traces); what counts as proof; where credentials come from.
- Never write a secret into `PROOF.md`. Write where it comes from.
- The user signs off before it counts.

## Proving a change

- Exercise what changed: the endpoint, the screen, the job. Include one failure case the change should handle.
- Show the evidence: the request and response, a screenshot, the log line or the trace. Passing tests are not this kind of proof.
- If a step can't run, because access is missing or an environment is down, say which step and why. Never report it as proven.

## Keeping it right

- When a step fails or turns out wrong, propose a fix to `PROOF.md`. The user approves it.
