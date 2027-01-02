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

import { runDoctor, formatReport, parseJsonc } from "../base-factory/hooks/doctor.mjs";
import { wireTsconfig, wireEslint, wireScripts, wireStacks } from "../src/wire.js";

const NEXT_ESLINT = `import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  globalIgnores([".next/**"]),
]);

export default eslintConfig;
`;

const installed = (extra = {}) =>
  project({
    ".claude/skillz.json": JSON.stringify({ stacks: ["typescript"], sharing: "team", pending: [] }),
    "package.json": JSON.stringify({ devDependencies: {} }),
    "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true } }),
    "eslint.config.mjs": NEXT_ESLINT,
    ...extra,
  });

test("doctor reports every unfinished step and passes once they are done", () => {
  const root = installed({ ".gitignore": ".skillz\n" });
  const open = runDoctor(root).checks.filter((c) => !c.ok).map((c) => c.label);
  assert.equal(open.length, 6);
  assert.match(formatReport(runDoctor(root)), /setup incomplete: 6 open items/);

  const done = installed({
    ".claude/skills/project-goals/GOALS.md": "# Goals\n- G1\n",
    ".claude/skills/prove-it/PROOF.md": "# Proof\n",
    "tsconfig.json": '{ "extends": "./.skillz/tsconfig.json" } // comment\n',
    "eslint.config.mjs": 'import skillz from "./.skillz/eslint.mjs";\nexport default [...skillz];\n',
    "package.json": JSON.stringify({ scripts: { lint: "eslint", typecheck: "tsc --noEmit", "lint:deps": "depcruise ." } }),
  });
  assert.ok(runDoctor(done).checks.every((c) => c.ok));
  assert.equal(formatReport(runDoctor(done)), "skillz setup complete.");
});

test("doctor keeps setup-validation open while it is pending", () => {
  const root = installed({ ".claude/skillz.json": JSON.stringify({ stacks: [], sharing: "team", pending: ["setup-validation"] }) });
  assert.ok(runDoctor(root).checks.some((c) => !c.ok && /setup-validation/.test(c.label)));
});

test("doctor says so when skillz is not installed", () => {
  assert.equal(runDoctor(project({})).installed, false);
});

test("parseJsonc reads tsconfig comments and trailing commas but keeps // inside strings", () => {
  assert.deepEqual(parseJsonc('{ "a": "http://x", /* c */ "b": [1,], }'), { a: "http://x", b: [1] });
});

test("wireTsconfig adds extends, removes true duplicates and flags false ones", () => {
  const root = project({ "tsconfig.json": JSON.stringify({ extends: "next/tsconfig", compilerOptions: { strict: true, noUncheckedIndexedAccess: false } }) });
  const r = wireTsconfig(root);
  const out = JSON.parse(readFileSync(path.join(root, "tsconfig.json"), "utf8"));
  assert.deepEqual(out.extends, ["next/tsconfig", "./.skillz/tsconfig.json"]);
  assert.equal(out.compilerOptions.strict, undefined);
  assert.equal(out.compilerOptions.noUncheckedIndexedAccess, false);
  assert.ok(r.left.some((l) => /noUncheckedIndexedAccess: false/.test(l)));
  assert.match(wireTsconfig(root).done[0], /already extends/);
});

test("wireTsconfig leaves a tsconfig with comments to the agent", () => {
  const root = project({ "tsconfig.json": '{ // c\n "compilerOptions": {} }' });
  assert.equal(wireTsconfig(root).done.length, 0);
  assert.match(readFileSync(path.join(root, "tsconfig.json"), "utf8"), /\/\/ c/);
});

test("wireEslint spreads skillz last in a Next.js defineConfig and is idempotent", () => {
  const root = project({ "eslint.config.mjs": NEXT_ESLINT });
  wireEslint(root);
  const out = readFileSync(path.join(root, "eslint.config.mjs"), "utf8");
  assert.match(out, /import nextVitals from "eslint-config-next\/core-web-vitals";\nimport skillz from "\.\/\.skillz\/eslint\.mjs";/);
  assert.match(out, /globalIgnores\(\["\.next\/\*\*"\]\),\n  \.\.\.skillz\n\]\);/);
  wireEslint(root);
  assert.equal(readFileSync(path.join(root, "eslint.config.mjs"), "utf8"), out);
});

test("wireEslint handles a plain exported array without a trailing comma", () => {
  const root = project({ "eslint.config.js": 'import js from "@eslint/js";\nexport default [\n  js.configs.recommended\n];\n' });
  wireEslint(root);
  assert.match(readFileSync(path.join(root, "eslint.config.js"), "utf8"), /js\.configs\.recommended,\n  \.\.\.skillz\n\];/);
});

test("wireScripts adds only missing scripts and keeps the indent", () => {
  const root = project({ "package.json": '{\n    "scripts": {\n        "lint": "next lint"\n    }\n}\n' });
  wireScripts(root);
  const text = readFileSync(path.join(root, "package.json"), "utf8");
  assert.equal(JSON.parse(text).scripts.lint, "next lint");
  assert.equal(JSON.parse(text).scripts.typecheck, "tsc --noEmit");
  assert.equal(JSON.parse(text).scripts["lint:deps"], "depcruise . --config .skillz/dependency-cruiser.cjs");
  assert.match(text, /^\{\n {4}"scripts"/);
});

test("wireStacks always leaves the judgment steps for setup-validation", () => {
  const root = installed();
  const r = wireStacks(root, new Set(["typescript"]));
  assert.ok(r.done.length >= 3);
  assert.ok(r.left.some((l) => /each rule bites/.test(l)));
  assert.ok(r.left.some((l) => /typescript-eslint/.test(l)));
  assert.ok(r.left.some((l) => /dependency-cruiser/.test(l)));
});

test("doctor keeps lint:deps open until the script exists", () => {
  const root = installed({ "package.json": JSON.stringify({ scripts: { lint: "eslint", typecheck: "tsc --noEmit" } }) });
  assert.ok(runDoctor(root).checks.some((c) => !c.ok && /lint:deps/.test(c.label)));
});
