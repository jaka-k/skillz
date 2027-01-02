import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { setHooksPath } from "../src/githooks.js";
import { runDoctor } from "../base-factory/hooks/doctor.mjs";

const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "base-factory");

const git = (root, ...args) =>
  spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd: root, encoding: "utf8" });

function repo(files = {}, { init = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "skillz-githooks-"));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  if (init) git(root, "init", "-q");
  return root;
}

const hooksPath = (root) => git(root, "config", "--get", "core.hooksPath").stdout.trim();

test("sets core.hooksPath to .githooks and is idempotent", () => {
  const root = repo();
  const first = setHooksPath(root, { sharing: "personal" });
  assert.equal(hooksPath(root), ".githooks");
  assert.match(first.done.join(), /core\.hooksPath/);
  assert.deepEqual(first.left, []);
  assert.match(setHooksPath(root, { sharing: "personal" }).done.join(), /already/);
});

test("leaves another hooks path (Husky) alone and says how to call the checks from it", () => {
  const root = repo();
  git(root, "config", "core.hooksPath", ".husky/_");
  const r = setHooksPath(root, { sharing: "team" });
  assert.equal(hooksPath(root), ".husky/_");
  assert.match(r.left.join(), /\.husky\/_.*node \.claude\/hooks\/check\.mjs/);
});

test("does not switch away from an existing .git/hooks/pre-commit, which would stop running", () => {
  const root = repo();
  writeFileSync(path.join(root, ".git", "hooks", "pre-commit"), "#!/bin/sh\necho mine\n");
  const r = setHooksPath(root, { sharing: "team" });
  assert.equal(hooksPath(root), "");
  assert.match(r.left.join(), /\.git\/hooks\/pre-commit/);
});

test("outside a git repo it sets nothing and says what to run later", () => {
  const root = repo({}, { init: false });
  const r = setHooksPath(root, { sharing: "team" });
  assert.match(r.left.join(), /not a git repository.*git config core\.hooksPath \.githooks/);
});

test("a team install with package.json gets a prepare script, so every clone sets the hooks path", () => {
  const root = repo({ "package.json": JSON.stringify({ name: "x", scripts: { build: "tsc" } }, null, 4) + "\n" });
  setHooksPath(root, { sharing: "team" });
  const text = readFileSync(path.join(root, "package.json"), "utf8");
  assert.equal(JSON.parse(text).scripts.prepare, "git config core.hooksPath .githooks || true");
  assert.match(text, /^ {4}"name"/m);

  const other = repo({ "package.json": JSON.stringify({ scripts: { prepare: "husky" } }) });
  const r = setHooksPath(other, { sharing: "team" });
  assert.equal(JSON.parse(readFileSync(path.join(other, "package.json"), "utf8")).scripts.prepare, "husky");
  assert.match(r.left.join(), /prepare script/);

  const personal = repo({ "package.json": "{}" });
  setHooksPath(personal, { sharing: "personal" });
  assert.equal(JSON.parse(readFileSync(path.join(personal, "package.json"), "utf8")).scripts, undefined);
});

// The real hook, in a real repo, calling the real check.mjs.
function hookedRepo(checkCommand) {
  const root = repo({
    ".claude/skillz.json": JSON.stringify({ stacks: [], sharing: "team", checks: [{ name: "rule", command: checkCommand, fix: "Fix the rule." }] }),
  });
  mkdirSync(path.join(root, ".claude", "hooks"), { recursive: true });
  copyFileSync(path.join(BASE, "hooks", "check.mjs"), path.join(root, ".claude", "hooks", "check.mjs"));
  mkdirSync(path.join(root, ".githooks"));
  copyFileSync(path.join(BASE, "githooks", "pre-commit"), path.join(root, ".githooks", "pre-commit"));
  spawnSync("chmod", ["+x", path.join(root, ".githooks", "pre-commit")]);
  setHooksPath(root, { sharing: "team" });
  git(root, "add", ".");
  return root;
}

test("the pre-commit hook blocks a commit with violations and shows the report", () => {
  const root = hookedRepo("echo 'src/a.ts: breaks the rule'; exit 1");
  const r = git(root, "commit", "-q", "-m", "x");
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /src\/a\.ts: breaks the rule/);
  assert.match(r.stdout + r.stderr, /fix the violations above, then commit again/);
  assert.equal(git(root, "rev-parse", "HEAD").status, 128, "nothing was committed");
});

test("the pre-commit hook lets a clean commit through, and --no-verify skips it", () => {
  const clean = hookedRepo("exit 0");
  assert.equal(git(clean, "commit", "-q", "-m", "x").status, 0);

  const failing = hookedRepo("exit 1");
  assert.equal(git(failing, "commit", "-q", "--no-verify", "-m", "x").status, 0);
});

test("doctor reports a pre-commit hook that git won't run", () => {
  const root = repo({
    ".claude/skillz.json": JSON.stringify({ stacks: [], sharing: "team", pending: [] }),
    ".githooks/pre-commit": "#!/bin/sh\n",
  });
  const open = () => runDoctor(root).checks.filter((c) => !c.ok).map((c) => c.label);
  assert.ok(open().some((l) => /pre-commit/.test(l)));
  git(root, "config", "core.hooksPath", ".githooks");
  assert.ok(!open().some((l) => /pre-commit/.test(l)));
});

test("does not switch when .git/hooks has any other hook, such as git-lfs's pre-push", () => {
  const root = repo();
  writeFileSync(path.join(root, ".git", "hooks", "pre-push"), "#!/bin/sh\ngit lfs pre-push \"$@\"\n");
  const r = setHooksPath(root, { sharing: "personal" });
  assert.equal(hooksPath(root), "");
  assert.match(r.left.join(), /pre-push/);
});

test("installing into a subfolder of a repo sets nothing and says why", () => {
  const root = repo({ "pkg/package.json": "{}" });
  const r = setHooksPath(path.join(root, "pkg"), { sharing: "team" });
  assert.equal(hooksPath(root), "");
  assert.match(r.left.join(), /subfolder/);
  assert.equal(JSON.parse(readFileSync(path.join(root, "pkg", "package.json"), "utf8")).scripts, undefined);
});

test("doctor accepts another hook manager whose pre-commit calls check.mjs", () => {
  const root = repo({
    ".claude/skillz.json": JSON.stringify({ stacks: [], sharing: "team", pending: [] }),
    ".githooks/pre-commit": "#!/bin/sh\n",
    ".husky/pre-commit": "npx lint-staged\nnode .claude/hooks/check.mjs\n",
  });
  git(root, "config", "core.hooksPath", ".husky");
  assert.ok(!runDoctor(root).checks.some((c) => !c.ok && /pre-commit/.test(c.label)));
});
