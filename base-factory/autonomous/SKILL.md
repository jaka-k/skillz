---
name: autonomous
description: Check that the user's phone can reach this session before a long autonomous run. Run before working while the user is away.
---

# Autonomous

A long run without the user only works if the session can reach them when it needs a decision. Check that before starting. If a step fails, don't start the run: tell the user what to fix.

## Check

1. **Remote Control is connected:** `CLAUDE_CODE_BRIDGE_SESSION_ID` is set in the shell. If it isn't, ask the user to run `/remote-control` (or start with `claude --rc`) and connect the Claude app.
2. **A push goes out:** send a test with `PushNotification`. Its result says why a push was not sent:
   - Mobile push is disabled in `/config`: ask the user to turn on "Push when Claude decides" and "Push when actions required".
   - The terminal is active: the push is skipped while the user is at the keyboard. Ask them to put the terminal away and reply from the phone.
   - Any other reason: show it to the user.
3. **The user confirms it arrived.** Only their answer proves delivery: the tool reports success even when nothing reached the phone.

## During the run

- Push when a decision blocks the run, when the run finishes, or when it fails. Never for routine progress.
- Lead with what the user acts on: "blocked: which auth provider?" tells more than "update".
