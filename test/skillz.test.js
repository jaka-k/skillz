import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { detectStack } from "../src/detect.js";
import { classify, mergeHooks, saveState, loadState, writeFiles } from "../src/install.js";
import { planFiles, renderRule } from "../src/template.js";
import { agentBrief } from "../src/brief.js";

function project(files) {
  const root = mkdtempSync(path.join(tmpdir(), "skillz-"));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  return root;
}

test("detects a Next.js app with route handlers as Next.js, React, TypeScript and a Next.js server", () => {
  const root = project({
    "package.json": JSON.stringify({ dependencies: { next: "15", react: "19" } }),
    "tsconfig.json": "{}",
    "next.config.mjs": "export default {}",
    "app/api/health/route.ts": "export function GET() {}",
  });
  const { stacks, servers } = detectStack(root);
  assert.deepEqual([...stacks.keys()].sort(), ["nextjs", "react", "typescript"]);
  assert.deepEqual([...servers.keys()], ["nextjs"]);
});

test("detects a Go server from net/http, and a Go library as no server", () => {
  const server = project({ "go.mod": "module x\n", "main.go": 'package main\nimport "net/http"\n' });
  assert.ok(detectStack(server).servers.has("go"));
  const lib = project({ "go.mod": "module x\n", "lib.go": "package lib\n" });
  assert.ok(detectStack(lib).stacks.has("go"));
  assert.ok(!detectStack(lib).servers.has("go"));
});

test("detects Python with FastAPI and Kotlin with Ktor as servers", () => {
  const py = detectStack(project({ "pyproject.toml": '[project]\ndependencies = ["fastapi"]\n' }));
  assert.ok(py.servers.has("python"));
  const kt = detectStack(project({ "build.gradle.kts": 'implementation("io.ktor:ktor-server-core")\n' }));
  assert.ok(kt.stacks.has("kotlin") && kt.servers.has("kotlin"));
});

test("detects nothing in an empty directory", () => {
  assert.equal(detectStack(project({})).stacks.size, 0);
});

test("keeps the Servers section only for server projects", () => {
  const rule = "# Go\n\n## Enforced by\n\n- lint\n\n## Servers\n\n- layered handlers\n\n## Judgment\n\n- TODO\n";
  assert.match(renderRule(rule, { server: true }), /## Servers/);
  const lib = renderRule(rule, { server: false });
  assert.doesNotMatch(lib, /Servers|layered handlers/);
  assert.match(lib, /## Judgment/);
  assert.doesNotMatch(renderRule("# Go\n\n## Servers\n\n- last section\n", { server: false }), /last section/);
});

test("merges the lint hook once and keeps existing hooks", () => {
  const ours = { hooks: { PostToolUse: [{ matcher: "Edit", hooks: [{ type: "command", command: "lint" }] }] } };
  const existing = { model: "x", hooks: { PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "other" }] }] } };
  const first = mergeHooks(existing, ours);
  assert.equal(first.added, 1);
  assert.equal(first.merged.model, "x");
  assert.equal(first.merged.hooks.PostToolUse.length, 2);
  assert.equal(mergeHooks(first.merged, ours).added, 0);
});

test("updates files skillz wrote, protects files someone changed, never plans GOALS.md", () => {
  const root = project({});
  const stacks = new Set(["go"]);
  const servers = new Set();
  const files = planFiles({ stacks, servers });
  assert.ok(!files.some((f) => f.target.endsWith("GOALS.md")));
  assert.ok(!files.some((f) => f.target.endsWith("PROOF.md")));

  writeFiles(root, files);
  saveState(root, { files, stacks, servers, sharing: "team", version: "test" });
  assert.ok(classify(root, files, loadState(root)).every((f) => f.status === "unchanged"));

  const rule = files.find((f) => f.kind === "rule");
  const newer = files.map((f) => (f === rule ? { ...f, content: f.content + "\n- new rule\n" } : f));
  assert.equal(classify(root, newer, loadState(root)).find((f) => f.kind === "rule").status, "update");

  writeFileSync(path.join(root, rule.target), "my own edits\n");
  assert.equal(classify(root, newer, loadState(root)).find((f) => f.kind === "rule").status, "modified");

  const goals = path.join(root, ".claude/skills/project-goals/GOALS.md");
  writeFileSync(goals, "my goals\n");
  writeFiles(root, files);
  assert.equal(readFileSync(goals, "utf8"), "my goals\n");
});

test("plans the configs of the chosen stacks into .skillz/, and nothing for stacks without configs", () => {
  const files = planFiles({ stacks: new Set(["typescript", "go"]), servers: new Set() });
  const configs = files.filter((f) => f.kind === "config").map((f) => f.target).sort();
  assert.deepEqual(configs, [
    path.join(".skillz", "dependency-cruiser.cjs"),
    path.join(".skillz", "eslint.mjs"),
    path.join(".skillz", "tsconfig.json"),
  ]);
});

test("the agent brief lists only the setup that is missing", () => {
  const all = agentBrief({ needsGoals: true, needsProof: true, newConfigs: true });
  assert.match(all, /^For the agent:/);
  assert.match(all, /GOALS\.md is empty/);
  assert.match(all, /PROOF\.md is empty/);
  assert.match(all, /setup-validation\/SKILL\.md/);
  assert.match(all, /Start with the goals/);

  const proofOnly = agentBrief({ needsGoals: false, needsProof: true, newConfigs: false });
  assert.doesNotMatch(proofOnly, /GOALS|setup-validation|Start with the goals/);
  assert.match(proofOnly, /PROOF\.md is empty/);

  assert.match(agentBrief({ needsGoals: false, needsProof: false, newConfigs: false }), /Everything is set up/);
});
