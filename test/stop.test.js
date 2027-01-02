import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const STOP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "base-factory", "hooks", "stop.mjs");

// A project whose only check passes once the file `ok` exists. Each run is logged
// outside the project, so counting runs doesn't change the working tree.
function project({ gitRepo = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "skillz-stop-"));
  const outside = mkdtempSync(path.join(tmpdir(), "skillz-stop-state-"));
  const log = path.join(outside, "runs.log");
  mkdirSync(path.join(root, ".claude"));
  writeFileSync(
    path.join(root, ".claude", "skillz.json"),
    JSON.stringify({
      stacks: [],
      checks: [{ name: "rule", command: `echo run >> "${log}"; test -f ok || { echo 'src/a.ts: breaks the rule'; exit 1; }`, fix: "Fix the rule." }],
    }),
  );
  if (gitRepo) {
    const git = (...args) => spawnSync("git", args, { cwd: root });
    git("init", "-q");
    git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init");
    git("add", ".");
    git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "skillz");
  }
  const hook = (input, ...args) => {
    const r = spawnSync("node", [STOP, ...args], {
      input: JSON.stringify({ session_id: "s1", cwd: root, ...input }),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: root, SKILLZ_STATE_DIR: outside },
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : null;
  };
  return {
    root,
    turnStart: () => hook({}, "--turn-start"),
    stop: (stopHookActive = false) => hook({ stop_hook_active: stopHookActive }),
    runs: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").length : 0),
    write: (name, content = "x") => writeFileSync(path.join(root, name), content),
  };
}

test("a turn that changed no files runs no checks, even when the project is failing", () => {
  const p = project();
  p.write("wip.txt"); // the user's own work in progress, before the turn
  p.turnStart();
  assert.equal(p.stop(), null);
  assert.equal(p.runs(), 0);
});

test("a failing check blocks the first stop and hands the report to Claude", () => {
  const p = project();
  p.turnStart();
  p.write("a.txt");
  const out = p.stop();
  assert.equal(out.decision, "block");
  assert.match(out.reason, /src\/a\.ts: breaks the rule/);
  assert.match(out.reason, /Fix: Fix the rule\./);
  assert.match(out.reason, /Fix these before you finish/);
});

test("still failing after the retry: the turn ends and the user sees what is left", () => {
  const p = project();
  p.turnStart();
  p.write("a.txt");
  assert.equal(p.stop().decision, "block");

  p.write("b.txt"); // Claude tried something, but the rule still breaks
  const out = p.stop(true);
  assert.equal(out.decision, undefined);
  assert.match(out.systemMessage, /Violations left after the agent's fix attempt/);
  assert.match(out.systemMessage, /src\/a\.ts: breaks the rule/);
  assert.equal(p.runs(), 2);
});

test("a retry that changed nothing reports the stored result without running the checks again", () => {
  const p = project();
  p.turnStart();
  p.write("a.txt");
  p.stop();
  const out = p.stop(true);
  assert.match(out.systemMessage, /breaks the rule/);
  assert.equal(p.runs(), 1);
});

test("an already reported failure is not reported again on a later turn that changed nothing", () => {
  const p = project();
  p.turnStart();
  p.write("a.txt");
  p.stop();
  p.stop(true);
  p.turnStart();
  assert.equal(p.stop(), null);
  assert.equal(p.runs(), 1);
});

test("once the agent fixes it, the stop passes silently", () => {
  const p = project();
  p.turnStart();
  p.write("a.txt");
  assert.equal(p.stop().decision, "block");
  p.write("ok");
  assert.equal(p.stop(true), null);
});

test("outside a git repo every stop runs the checks", () => {
  const p = project({ gitRepo: false });
  p.turnStart();
  assert.equal(p.stop().decision, "block");
  assert.equal(p.runs(), 1);
});

test("when another Stop hook caused the retry, the first skillz report still goes to Claude", () => {
  const p = project();
  p.turnStart();
  p.write("a.txt");
  const out = p.stop(true); // stop_hook_active, but skillz never blocked in this chain
  assert.equal(out.decision, "block");
  assert.match(out.reason, /breaks the rule/);
});
