#!/usr/bin/env node
// Run the static checks when the agent ends a turn in which it changed files.
//
// UserPromptSubmit (`--turn-start`): remember the state of the working tree.
// Stop: if the tree changed during the turn, run check.mjs.
//   - First failure: block the stop and hand the report to Claude, so it tries once to fix it.
//   - Still failing on that retry (`stop_hook_active`): let the turn end and show the
//     remaining violations to the user, before they stage anything.
// A failure that was already reported is not reported again until files change.
// No dependencies: this file is copied into projects as is.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatResults, runChecks } from "./check.mjs";

const sha = (text) => createHash("sha256").update(text).digest("hex");

const git = (root, args) => spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

// A fingerprint of the working tree: staged and unstaged diffs, plus size and mtime of
// untracked files. null outside a git repo, where every stop runs the checks.
export function fingerprint(root) {
  const status = git(root, ["status", "--porcelain=v1", "-uall", "-z"]);
  if (status.status !== 0) return null;
  const parts = [status.stdout, git(root, ["diff", "--binary"]).stdout, git(root, ["diff", "--cached", "--binary"]).stdout];
  for (const entry of status.stdout.split("\0")) {
    if (!entry.startsWith("?? ")) continue;
    const file = path.join(root, entry.slice(3));
    try {
      const s = statSync(file);
      parts.push(`${entry}:${s.size}:${s.mtimeMs}`);
    } catch {
      parts.push(entry);
    }
  }
  return sha(parts.join("\n"));
}

// State lives outside the project, one file per project and session, so nothing needs git-ignoring.
function stateFile(root, session) {
  const dir = process.env.SKILLZ_STATE_DIR || path.join(tmpdir(), "skillz");
  mkdirSync(dir, { recursive: true });
  return path.join(dir, `stop-${sha(`${root}\n${session ?? ""}`).slice(0, 16)}.json`);
}

function load(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

const save = (file, state) => writeFileSync(file, JSON.stringify(state));

const reply = (obj) => process.stdout.write(JSON.stringify(obj));

/**
 * Decide what the Stop hook does. Returns the JSON to print, or null to stay silent.
 * @param {{ root: string, session?: string, stopHookActive: boolean }} input
 */
export async function onStop({ root, session, stopHookActive }) {
  const file = stateFile(root, session);
  const state = load(file);
  const fp = fingerprint(root);
  const unchanged = fp !== null && fp === state.checked;
  // A retry counts only when skillz blocked: stop_hook_active is also true when another Stop hook did.
  const retry = stopHookActive && state.blocked === true;

  // Claude retried but changed nothing: the old report still stands.
  if (unchanged && retry && state.report) {
    save(file, { ...state, blocked: false });
    return userReport(state.report);
  }
  // Nothing changed since the last check: its result is known and was already reported.
  if (unchanged) return null;
  // The agent changed nothing this turn: whatever is on disk is the user's work in progress.
  if (fp !== null && fp === state.turnStart && !retry) return null;

  const results = await runChecks(root);
  const failed = results.some((r) => r.status === "fail");
  const report = failed ? formatResults(results) : null;
  const block = failed && !retry;
  save(file, { ...state, checked: fp, report, blocked: block });
  if (!failed) return null;

  if (block) {
    return {
      decision: "block",
      reason: `${report}\n\nFix these before you finish, then stop. Never weaken a rule or add a suppression to pass. If one can't be fixed, say why.`,
    };
  }
  return userReport(report);
}

const userReport = (report) => ({
  systemMessage: `Violations left after the agent's fix attempt. Review them before you stage:\n${report}`,
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let input = {};
  try {
    input = JSON.parse(await new Response(process.stdin).text());
  } catch {
    input = {};
  }
  const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  if (!existsSync(path.join(root, ".claude"))) process.exit(0);

  if (process.argv.includes("--turn-start")) {
    const file = stateFile(root, input.session_id);
    save(file, { ...load(file), turnStart: fingerprint(root), blocked: false });
    process.exit(0);
  }

  const out = await onStop({ root, session: input.session_id, stopHookActive: input.stop_hook_active === true });
  if (out) reply(out);
  process.exit(0);
}
