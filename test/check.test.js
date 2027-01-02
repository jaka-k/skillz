import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { exitCode, formatResults, projectStacks, runChecks } from "../base-factory/hooks/check.mjs";

function project(files) {
  const root = mkdtempSync(path.join(tmpdir(), "skillz-check-"));
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(root, name);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

// A fake tool: prints `output` and exits with `status`.
const tool = (output, status = 0) => `#!/bin/sh\nprintf '%s\\n' "${output}" "$*"\nexit ${status}\n`;

function executable(root, ...names) {
  for (const name of names) chmodSync(path.join(root, name), 0o755);
}

// Run with only the fake tools (plus the system basics: sh, which) on PATH,
// so the results don't depend on what is installed on this machine.
async function withPath(binDir, fn) {
  const saved = process.env.PATH;
  process.env.PATH = `${binDir}:/usr/bin:/bin`;
  try {
    return await fn();
  } finally {
    process.env.PATH = saved;
  }
}

const byName = (results) => Object.fromEntries(results.map((r) => [`${r.stack}/${r.name}`, r]));

test("typescript: runs the project's scripts, reports failures with output and fix, skips missing scripts", async () => {
  const root = project({
    "tsconfig.json": "{}",
    "package.json": JSON.stringify({ scripts: { lint: "node lint.js", typecheck: "node -e 0" } }),
    "lint.js": "console.error('src/a.ts: no-explicit-any'); process.exit(1)",
  });
  const r = byName(await runChecks(root, { stacks: ["typescript"] }));
  assert.equal(r["typescript/eslint"].status, "fail");
  assert.match(r["typescript/eslint"].output, /no-explicit-any/);
  assert.equal(r["typescript/eslint"].command, "npm run --silent lint");
  assert.equal(r["typescript/tsc"].status, "pass");
  assert.equal(r["typescript/dependency-cruiser"].status, "skip");
  assert.equal(r["typescript/prettier"].status, "skip");
});

test("typescript: without scripts, falls back to the local binary when its config exists", async () => {
  const root = project({
    "tsconfig.json": "{}",
    "package.json": "{}",
    "eslint.config.mjs": "export default []",
    "node_modules/.bin/eslint": tool("eslint ran"),
  });
  executable(root, "node_modules/.bin/eslint");
  const r = byName(await runChecks(root, { stacks: ["typescript"] }));
  assert.equal(r["typescript/eslint"].status, "pass");
  assert.equal(r["typescript/eslint"].command, "node_modules/.bin/eslint --max-warnings 0 .");
  assert.equal(r["typescript/tsc"].status, "skip");
  assert.match(r["typescript/tsc"].note, /tsc is not installed/);
});

test("go: gofmt fails on listed files but ignores vendor/, golangci-lint runs on all packages", async () => {
  const root = project({
    "go.mod": "module x\n",
    "bin/gofmt": "#!/bin/sh\nprintf 'vendor/dep/x.go\\ninternal/billing/bad.go\\n'\n",
    "bin/golangci-lint": tool("0 issues"),
  });
  executable(root, "bin/gofmt", "bin/golangci-lint");
  const r = byName(await withPath(path.join(root, "bin"), () => runChecks(root, { stacks: ["go"] })));
  assert.equal(r["go/gofmt"].status, "fail");
  assert.equal(r["go/gofmt"].output, "internal/billing/bad.go");
  assert.equal(r["go/golangci-lint"].status, "pass");
  assert.equal(r["go/golangci-lint"].command, "golangci-lint run ./...");
});

// A fake `go` whose GOPATH is <root>/gopath, and a fake `curl` that serves an install
// script creating golangci-lint in the folder given to -b (or serves nothing when `works` is false).
function goToolchain(root, { works = true } = {}) {
  writeFileSync(path.join(root, "bin/go"), `#!/bin/sh\n[ "$1 $2" = "env GOPATH" ] && echo "${root}/gopath"\n`);
  const script = works ? `mkdir -p "\\$2"; printf '#!/bin/sh\\necho 0 issues\\n' > "\\$2/golangci-lint"; chmod +x "\\$2/golangci-lint"` : "";
  writeFileSync(path.join(root, "bin/curl"), works ? `#!/bin/sh\ncat <<EOF\n${script}\nEOF\n` : "#!/bin/sh\necho 'curl: (6) Could not resolve host' >&2\nexit 6\n");
  executable(root, "bin/go", "bin/curl");
}

test("go: gofmt passes when only vendor/ is unformatted; a missing golangci-lint is installed into GOPATH/bin", async () => {
  const root = project({ "go.mod": "module x\n", "bin/gofmt": "#!/bin/sh\nprintf 'vendor/dep/x.go\\n'\n" });
  executable(root, "bin/gofmt");
  goToolchain(root);
  const r = byName(await withPath(path.join(root, "bin"), () => runChecks(root, { stacks: ["go"] })));
  assert.equal(r["go/gofmt"].status, "pass");
  assert.equal(r["go/golangci-lint"].status, "pass");
  assert.equal(r["go/golangci-lint"].command, "golangci-lint run ./...");
  assert.match(r["go/golangci-lint"].note, /installed golangci-lint v2\.\d+\.\d+ into .*gopath\/bin/);

  const again = byName(await withPath(path.join(root, "bin"), () => runChecks(root, { stacks: ["go"] })));
  assert.equal(again["go/golangci-lint"].status, "pass");
  assert.equal(again["go/golangci-lint"].note, undefined);
});

test("go: a failed golangci-lint install is reported as not run, with the command, and not retried on the next run", async () => {
  const root = project({ "go.mod": "module x\n", "bin/gofmt": "#!/bin/sh\n" });
  executable(root, "bin/gofmt");
  goToolchain(root, { works: false });
  const calls = path.join(root, "curl-calls");
  writeFileSync(path.join(root, "bin/curl"), `#!/bin/sh\necho call >> "${calls}"\necho 'curl: (6) Could not resolve host' >&2\nexit 6\n`);
  executable(root, "bin/curl");
  const state = mkdtempSync(path.join(tmpdir(), "skillz-check-state-"));
  process.env.SKILLZ_STATE_DIR = state;
  try {
    const r = byName(await withPath(path.join(root, "bin"), () => runChecks(root, { stacks: ["go"] })));
    assert.equal(r["go/golangci-lint"].status, "skip");
    assert.match(r["go/golangci-lint"].note, /Could not resolve host/);
    assert.match(r["go/golangci-lint"].note, /curl -sSfL https:\/\/golangci-lint\.run\/install\.sh/);
    await withPath(path.join(root, "bin"), () => runChecks(root, { stacks: ["go"] }));
    assert.equal(readFileSync(calls, "utf8").trim().split("\n").length, 1, "install tried once");
  } finally {
    delete process.env.SKILLZ_STATE_DIR;
  }
});

test("go: gofmt ignores vendor/ and node_modules/ at any depth", async () => {
  const root = project({
    "go.mod": "module x\n",
    "bin/gofmt": "#!/bin/sh\nprintf 'tools/vendor/x.go\\nweb/node_modules/y.go\\n'\n",
    "bin/golangci-lint": tool("0 issues"),
  });
  executable(root, "bin/gofmt", "bin/golangci-lint");
  const r = byName(await withPath(path.join(root, "bin"), () => runChecks(root, { stacks: ["go"] })));
  assert.equal(r["go/gofmt"].status, "pass");
});

test("a check past the timeout fails with 'timed out', and the processes it started are killed", async () => {
  const pidFile = path.join(mkdtempSync(path.join(tmpdir(), "skillz-pid-")), "pid");
  const root = project({
    ".claude/skillz.json": JSON.stringify({ stacks: [], checks: [{ name: "slow", command: `sleep 30 & echo $! > "${pidFile}"; wait` }] }),
  });
  process.env.SKILLZ_CHECK_TIMEOUT_MS = "500";
  try {
    const r = byName(await runChecks(root));
    assert.equal(r["project/slow"].status, "fail");
    assert.match(r["project/slow"].output, /timed out/);
  } finally {
    delete process.env.SKILLZ_CHECK_TIMEOUT_MS;
  }
  const pid = Number(readFileSync(pidFile, "utf8"));
  await new Promise((r) => setTimeout(r, 100));
  assert.throws(() => process.kill(pid, 0), "the background sleep was killed");
});

test("python: uses ruff from .venv, runs import-linter only when it is configured", async () => {
  const files = {
    ".venv/bin/ruff": "#!/bin/sh\nif [ \"$1\" = check ]; then echo 'app/x.py: F401'; exit 1; fi\n",
    ".venv/bin/lint-imports": tool("Contracts: 1 kept"),
  };
  const bare = project({ "pyproject.toml": "[project]\nname = 'x'\n", ...files });
  executable(bare, ".venv/bin/ruff", ".venv/bin/lint-imports");
  const r = byName(await withPath("/nonexistent", () => runChecks(bare, { stacks: ["python"] })));
  assert.equal(r["python/ruff format"].status, "pass");
  assert.equal(r["python/ruff check"].status, "fail");
  assert.match(r["python/ruff check"].output, /F401/);
  assert.equal(r["python/import-linter"].status, "skip");

  const contracts = project({ "pyproject.toml": "[tool.importlinter]\nroot_package = 'app'\n", ...files });
  executable(contracts, ".venv/bin/ruff", ".venv/bin/lint-imports");
  const c = byName(await withPath("/nonexistent", () => runChecks(contracts, { stacks: ["python"] })));
  assert.equal(c["python/import-linter"].status, "pass");
});

test("python: says ruff is missing instead of passing silently", async () => {
  const root = project({ "pyproject.toml": "[project]\n" });
  const r = byName(await withPath("/nonexistent", () => runChecks(root, { stacks: ["python"] })));
  assert.equal(r["python/ruff check"].status, "skip");
  assert.match(r["python/ruff check"].note, /ruff is not installed/);
});

test("kotlin: prefers the Gradle ktlint plugin, falls back to ktlint on PATH, otherwise skips", async () => {
  const plugin = project({
    "build.gradle.kts": 'plugins { id("org.jlleitschuh.gradle.ktlint") }\n',
    gradlew: tool("BUILD SUCCESSFUL"),
  });
  executable(plugin, "gradlew");
  const p = byName(await withPath("/nonexistent", () => runChecks(plugin, { stacks: ["kotlin"] })));
  assert.equal(p["kotlin/ktlint"].status, "pass");
  assert.equal(p["kotlin/ktlint"].command, "./gradlew --quiet ktlintCheck");

  const cli = project({ "build.gradle.kts": "", "bin/ktlint": tool("Main.kt:3:1: Unexpected indentation", 1) });
  executable(cli, "bin/ktlint");
  const k = byName(await withPath(path.join(cli, "bin"), () => runChecks(cli, { stacks: ["kotlin"] })));
  assert.equal(k["kotlin/ktlint"].status, "fail");
  assert.match(k["kotlin/ktlint"].output, /Unexpected indentation/);

  const none = project({ "build.gradle.kts": "" });
  const n = byName(await withPath("/nonexistent", () => runChecks(none, { stacks: ["kotlin"] })));
  assert.equal(n["kotlin/ktlint"].status, "skip");
});

test("project checks from .claude/skillz.json run next to the stack checks", async () => {
  const root = project({
    ".claude/skillz.json": JSON.stringify({
      stacks: [],
      checks: [{ name: "konsist", command: "echo 'feature:a imports feature:b' && exit 1", fix: "Go through core:data." }],
    }),
  });
  const r = byName(await runChecks(root));
  assert.equal(r["project/konsist"].status, "fail");
  assert.match(r["project/konsist"].output, /feature:a imports feature:b/);
  assert.match(formatResults(Object.values(r)), /Fix: Go through core:data\./);
});

test("stacks come from .claude/skillz.json, or from marker files without it", () => {
  assert.deepEqual(projectStacks(project({ ".claude/skillz.json": JSON.stringify({ stacks: ["go", "typescript"] }) })), ["go", "typescript"]);
  assert.deepEqual(projectStacks(project({ "go.mod": "", "pyproject.toml": "", "build.gradle.kts": "" })), ["go", "python", "kotlin"]);
});

test("skipped checks pass by default and fail with --strict; the report never hides them", () => {
  const results = [
    { stack: "go", name: "gofmt", status: "pass", command: "gofmt -l ." },
    { stack: "go", name: "golangci-lint", status: "skip", note: "neither golangci-lint nor go is installed" },
  ];
  assert.equal(exitCode(results), 0);
  assert.equal(exitCode(results, { strict: true }), 1);
  assert.match(formatResults(results), /not run, neither golangci-lint/);
  assert.match(formatResults(results, { strict: true }), /1 of 2 checks failed/);
});

test("typescript: an installed eslint without a config or script is not run", async () => {
  const root = project({ "tsconfig.json": "{}", "package.json": "{}", "node_modules/.bin/eslint": tool("eslint ran") });
  executable(root, "node_modules/.bin/eslint");
  const r = byName(await runChecks(root, { stacks: ["typescript"] }));
  assert.equal(r["typescript/eslint"].status, "skip");
  assert.match(r["typescript/eslint"].note, /no eslint config/);
});

test("a long failure is cut in the report, and the full output is written to a log file named in the report", async () => {
  const root = project({
    "gen.js": "for (let i = 0; i < 150; i++) console.log(`src/f${i}.ts: error ${i}`); process.exit(1);",
    ".claude/skillz.json": JSON.stringify({ stacks: [], checks: [{ name: "tsc", command: "node gen.js" }] }),
  });
  const results = await runChecks(root);
  const report = formatResults(results);
  assert.match(report, /src\/f59\.ts: error 59/);
  assert.doesNotMatch(report, /src\/f60\.ts/);
  const log = report.match(/full output in (\S+)/)?.[1];
  assert.ok(log, `no log path in the report:\n${report}`);
  const full = readFileSync(log, "utf8");
  assert.match(full, /src\/f0\.ts: error 0/);
  assert.match(full, /src\/f149\.ts: error 149/);
});

test("a short failure stays whole in the report and names no log file", async () => {
  const root = project({
    ".claude/skillz.json": JSON.stringify({ stacks: [], checks: [{ name: "tsc", command: "echo 'src/a.ts: error'; exit 1" }] }),
  });
  const report = formatResults(await runChecks(root));
  assert.match(report, /src\/a\.ts: error/);
  assert.doesNotMatch(report, /full output in/);
});
