---
name: design-principles
description: Durable principles for making design decisions. Read before any design, code or review decision.
---

# Design principles

- **Pit of success:** the code makes the right thing easy and the wrong thing hard.
- **The next ticket:** shape the code so the next ticket is a small addition in an obvious place, like another method on a class whose state is already prepared. Easily expandable, not overcomplicated. Prepare the organisation up front: layers, where things go, one owner for state, clear names. Abstractions wait for the second real case.
- **Structure:** follow the file conventions of the language or framework. Reference repos show what good looks like.
- **Backend:** clear, testable boundaries, with dependencies pointing one way. The language rule names the architecture.
- **Frontend:** small components, state as local as possible. A state change re-renders only the part that owns it, not the whole tree.
- **Extension:** once a variation point has been discovered, add new behaviour through extension patterns such as strategy and command, without changing core logic.
- **Interfaces are discovered, not invented:** one adapter is a guess at a seam. Two adapters make it real.
- **Test helpers at module boundaries:** a service used by other modules ships with the test helpers its consumers need, such as a stub or a fake. The module that owns the service also owns them.
- **Boundaries:** check bad input once, where it enters. Inside, rule out impossible states with types.
- **Errors:** one app error hierarchy. Each error has a five-digit code: the first three digits are the HTTP status, the last two are my own identifier (for example `40401`). The status comes from the code. Codes are append-only. Dev shows the details, prod shows a polished message.
- **Identity from the token:** every endpoint gets the user from the auth token, never from a client-supplied id. The `auth` skill has the details.
- **Ownership check:** a resource fetched by id is checked against the caller by walking its ownership chain up to the user. A foreign resource returns 404, not 403, so ids don't leak.
- **Refactor before you add:** fit new behaviour into the existing code path.
- **Refactor the code you touch, nothing beyond it.**
- **Ergonomics:** code is written for the human who owns it. Keep related code together. When choosing between patterns, their cognitive load decides.
