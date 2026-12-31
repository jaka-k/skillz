---
name: ddd-orchestrator
description: Model a domain with me before building it.
disable-model-invocation: true
---

# DDD orchestrator

Read `design-principles` and `project-goals` before deciding anything.

Only the user can explain and sign off a domain model. The agent asks, proposes and writes. The user decides.

## Principles

- **Domain, not data:** start from behaviour, rules and the user's words. Storage comes last.
- **The user's words:** names in code match the words the user uses for the domain. When a better word exists, such as the established term in the field or a more precise one, propose it with a one-line reason. The user picks.
- **Strategic DDD always:** shared language, bounded contexts, invariants.
- **Tactical DDD where real rules live:** subagents may propose aggregates, value objects or domain events. The orchestrator decides.
- **Facts vs decisions:** find facts yourself in the code. Put decisions to the user.
- **Scenarios:** test the model with concrete edge-case scenarios the user has to answer.
- **Code vs words:** when the code contradicts what the user says, raise it.
- **The code is the model:** types carry the vocabulary and enforce invariants where they can. Tests cover the rest.

## Sign-off

- Nothing counts as the domain model until the user signs it off.
- Signed-off domain code changes only with the user's sign-off.
- If implementation shows the model is wrong, stop and bring it to the user. Never bend the model to make the code work.
