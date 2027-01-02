#!/usr/bin/env node
// Run every static check for this project's stacks and report what fails.
// One runner for every trigger: the Stop hook, the pre-commit hook, CI and by hand.
// It checks the whole project as it is on disk. There is no baseline: every
// violation counts.
// No dependencies: this file is copied into projects as is.
//
// Usage: node .claude/hooks/check.mjs [--strict] [--stack <id>]...
//   --strict  a check that could not run (tool not installed) counts as a failure
//   --stack   check only these stacks (default: the stacks in .claude/skillz.json)
// Exit 0 when every check that ran passed, 1 otherwise.

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Per check, well under the Stop hook's timeout (settings.json), so a slow check is
// reported as a failure instead of the hook being killed without a report.
const timeoutMs = () => Number(process.env.SKILLZ_CHECK_TIMEOUT_MS) || 8 * 60_000;
const INSTALL_TIMEOUT_MS = 3 * 60_000;
const INSTALL_RETRY_MS = 24 * 60 * 60_000;
// golangci-lint is installed from its official binaries, pinned. Its docs advise against
// `go install` (builds with whatever Go is local); bump the version here.
export const GOLANGCI_VERSION = "v2.16.0";
const GOLANGCI_INSTALLER = "https://golangci-lint.run/install.sh";
const MAX_LINES = 60;

const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : null);

function readJson(file) {
  try {
    return JSON.parse(read(file) ?? "null");
  } catch {
    return null;
  }
}

const onPath = (bin) => spawnSync("which", [bin], { stdio: "ignore" }).status === 0;

// The first of `files` that exists in `root`.
const firstFile = (root, files) => files.find((f) => existsSync(path.join(root, f)));

// Stacks come from the install state. Without it, fall back to the files that mark each stack.
export function projectStacks(root) {
  const state = readJson(path.join(root, ".claude", "skillz.json"));
  if (Array.isArray(state?.stacks)) return state.stacks;
  const stacks = [];
  if (existsSync(path.join(root, "tsconfig.json"))) stacks.push("typescript");
  if (existsSync(path.join(root, "go.mod"))) stacks.push("go");
  if (firstFile(root, ["pyproject.toml", "requirements.txt", "setup.py", "Pipfile"])) stacks.push("python");
  if (firstFile(root, ["build.gradle.kts", "settings.gradle.kts"])) stacks.push("kotlin");
  return stacks;
}

function packageManager(root) {
  if (existsSync(path.join(root, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(path.join(root, "yarn.lock"))) return "yarn";
  if (firstFile(root, ["bun.lock", "bun.lockb"])) return "bun";
  return "npm";
}

// A Node tool: the project's script when it has one (its own flags and config),
// otherwise the locally installed binary.
function nodeTool(root, { script, bin, args, when = () => true }) {
  const scripts = readJson(path.join(root, "package.json"))?.scripts ?? {};
  if (scripts[script]) {
    const pm = packageManager(root);
    return { cmd: pm, args: pm === "npm" ? ["run", "--silent", script] : ["run", script] };
  }
  if (!bin) return { skip: `no "${script}" script in package.json` };
  const local = path.join(root, "node_modules", ".bin", bin);
  if (!existsSync(local)) return { skip: `no "${script}" script and ${bin} is not installed in node_modules` };
  if (!when()) return { skip: `no "${script}" script and no ${bin} config` };
  return { cmd: local, args };
}

// A Python tool: the project's virtualenv first, then PATH.
function pythonTool(root, bin, args) {
  for (const venv of [".venv", "venv"]) {
    const local = path.join(root, venv, "bin", bin);
    if (existsSync(local)) return { cmd: local, args };
  }
  if (onPath(bin)) return { cmd: bin, args };
  return { skip: `${bin} is not installed (not in .venv/, venv/ or on PATH)` };
}

const stateDir = () => process.env.SKILLZ_STATE_DIR || path.join(tmpdir(), "skillz");

function goBinDir() {
  const r = spawnSync("go", ["env", "GOPATH"], { encoding: "utf8" });
  const gopath = r.status === 0 ? r.stdout.trim().split(path.delimiter)[0] : "";
  return gopath ? path.join(gopath, "bin") : null;
}

// golangci-lint from PATH or $(go env GOPATH)/bin. When it is missing, install the pinned binary there.
function golangciLint() {
  const args = ["run", "./..."];
  const shown = ["golangci-lint", ...args].join(" ");
  if (onPath("golangci-lint")) return { cmd: "golangci-lint", args };
  if (!onPath("go")) return { skip: "go is not installed" };
  const binDir = goBinDir();
  if (!binDir) return { error: "golangci-lint is not installed, and `go env GOPATH` gave no folder to install it into." };
  const local = path.join(binDir, "golangci-lint");
  if (existsSync(local)) return { cmd: local, args, shown };
  const install = `curl -sSfL ${GOLANGCI_INSTALLER} | sh -s -- -b "${binDir}" ${GOLANGCI_VERSION}`;
  // A failed install (no network, no curl) is not retried for a day: each try can take minutes.
  const failedFile = path.join(stateDir(), `golangci-install-failed-${GOLANGCI_VERSION}.txt`);
  const failed = existsSync(failedFile) ? readFileSync(failedFile, "utf8") : null;
  if (failed !== null && Date.now() - statSync(failedFile).mtimeMs < INSTALL_RETRY_MS) {
    return { skip: `golangci-lint is not installed; installing it failed earlier${failed ? `: ${failed}` : ""}. Install it by hand: ${install}` };
  }
  const r = spawnSync("sh", ["-c", install], { encoding: "utf8", timeout: INSTALL_TIMEOUT_MS });
  if (r.status !== 0 || !existsSync(local)) {
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
    mkdirSync(stateDir(), { recursive: true });
    writeFileSync(failedFile, out);
    return { skip: `golangci-lint is not installed, and installing it failed${out ? `: ${out}` : ""}. Install it by hand: ${install}` };
  }
  return { cmd: local, args, shown, note: `installed golangci-lint ${GOLANGCI_VERSION} into ${binDir}` };
}

const gradleBuild = (root) =>
  ["build.gradle.kts", "build.gradle", "settings.gradle.kts", "gradle/libs.versions.toml"]
    .map((f) => read(path.join(root, f)) ?? "")
    .join("\n");

// Each check: name, a resolver returning { cmd, args }, { skip } or { error }, the fix hint,
// and optionally `failOnOutput` for tools that list problems but exit 0 (gofmt -l).
export const CHECKS = {
  typescript: [
    {
      name: "eslint",
      resolve: (root) =>
        nodeTool(root, {
          script: "lint",
          bin: "eslint",
          args: ["--max-warnings", "0", "."],
          when: () => Boolean(firstFile(root, ["eslint.config.mjs", "eslint.config.js", "eslint.config.cjs", "eslint.config.ts", "eslint.config.mts"])),
        }),
      fix: "`eslint --fix` handles the auto-fixable rules; fix the rest by hand. Never disable a rule to pass.",
    },
    {
      name: "tsc",
      resolve: (root) =>
        nodeTool(root, { script: "typecheck", bin: "tsc", args: ["--noEmit"], when: () => existsSync(path.join(root, "tsconfig.json")) }),
      fix: "Fix the type errors. No `any`, no `as` casts, no `@ts-ignore`.",
    },
    {
      name: "prettier",
      resolve: (root) => nodeTool(root, { script: "format:check" }),
      fix: "Run prettier --write on the listed files.",
    },
    {
      name: "dependency-cruiser",
      resolve: (root) => nodeTool(root, { script: "lint:deps" }),
      fix: "Import other packages through their entry points only, and break import cycles.",
    },
  ],
  go: [
    {
      name: "gofmt",
      resolve: () => (onPath("gofmt") ? { cmd: "gofmt", args: ["-l", "."] } : { skip: "gofmt is not installed" }),
      failOnOutput: (out) => out.split("\n").filter((l) => l.trim() && !/(^|\/)(vendor|node_modules)\//.test(l)),
      fix: "Run gofmt -w on the listed files.",
    },
    {
      name: "golangci-lint",
      resolve: golangciLint,
      fix: "Fix each finding. Never add a //nolint to pass.",
    },
  ],
  python: [
    {
      name: "ruff format",
      resolve: (root) => pythonTool(root, "ruff", ["format", "--check", "."]),
      fix: "Run ruff format.",
    },
    {
      name: "ruff check",
      resolve: (root) => pythonTool(root, "ruff", ["check", "."]),
      fix: "`ruff check --fix` handles the auto-fixable rules; fix the rest by hand. Never add a # noqa to pass.",
    },
    {
      name: "import-linter",
      resolve: (root) => {
        const configured =
          existsSync(path.join(root, ".importlinter")) ||
          /\[tool\.importlinter\]/.test(read(path.join(root, "pyproject.toml")) ?? "") ||
          /\[importlinter\]/.test(read(path.join(root, "setup.cfg")) ?? "");
        if (!configured) return { skip: "no import-linter config" };
        return pythonTool(root, "lint-imports", []);
      },
      fix: "The import breaks a module contract. Import through the module's public surface instead.",
    },
  ],
  kotlin: [
    {
      name: "ktlint",
      resolve: (root) => {
        const gradlew = existsSync(path.join(root, "gradlew"));
        if (gradlew && /ktlint/.test(gradleBuild(root))) return { cmd: "./gradlew", args: ["--quiet", "ktlintCheck"] };
        if (onPath("ktlint")) return { cmd: "ktlint", args: [] };
        return { skip: "ktlint is not installed and the Gradle build has no ktlint plugin" };
      },
      fix: "Run ktlint --format (or ./gradlew ktlintFormat).",
    },
  ],
};

// Checks the project adds itself, such as a Konsist module or an architecture test:
// .claude/skillz.json → "checks": [{ "name": "konsist", "command": "./gradlew :quality:konsist:test", "fix": "..." }]
function projectChecks(root) {
  const state = readJson(path.join(root, ".claude", "skillz.json"));
  const list = Array.isArray(state?.checks) ? state.checks : [];
  return list
    .filter((c) => c && typeof c.name === "string" && typeof c.command === "string")
    .map((c) => ({
      stack: "project",
      name: c.name,
      resolve: () => ({ cmd: "sh", args: ["-c", c.command], shown: c.command }),
      fix: c.fix ?? "",
    }));
}

function run(root, cmd, args) {
  return new Promise((resolve) => {
    let out = "";
    // Its own process group, so a timeout also kills what it started (npm run → eslint, sh → sleep).
    const child = spawn(cmd, args, { cwd: root, detached: true, env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" } });
    const limit = timeoutMs();
    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }, limit);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ status: 127, out: String(err.message) });
    });
    child.on("close", (status, signal) => {
      clearTimeout(timer);
      resolve({ status: signal ? 124 : status, out: signal ? `${out}\ntimed out after ${Math.round(limit / 1000)} seconds` : out });
    });
  });
}

/**
 * @returns {Promise<{ stack: string, name: string, status: "pass" | "fail" | "skip", command?: string, output?: string, log?: string, note?: string, fix?: string }[]>}
 */
export async function runChecks(root, { stacks = projectStacks(root) } = {}) {
  const planned = [
    ...stacks.flatMap((stack) => (CHECKS[stack] ?? []).map((check) => ({ stack, ...check }))),
    ...projectChecks(root),
  ];
  return Promise.all(
    planned.map(async (check) => {
      const base = { stack: check.stack, name: check.name };
      const how = check.resolve(root);
      if (how.skip) return { ...base, status: "skip", note: how.skip };
      if (how.error) return { ...base, status: "fail", command: check.name, output: how.error, fix: check.fix };
      const shownCmd = path.isAbsolute(how.cmd) ? path.relative(root, how.cmd) : how.cmd;
      const command = how.shown ?? [shownCmd, ...how.args].join(" ");
      const { status, out } = await run(root, how.cmd, how.args);
      const listed = check.failOnOutput ? check.failOnOutput(out) : null;
      const failed = status !== 0 || (listed !== null && listed.length > 0);
      if (!failed) return { ...base, status: "pass", command, note: how.note };
      const output = (listed?.length ? listed.join("\n") : out).trim();
      return { ...base, status: "fail", command, note: how.note, output, log: writeLog(root, base, output), fix: check.fix };
    }),
  );
}

// Output longer than MAX_LINES goes whole into a log file outside the project; the report keeps the start.
function writeLog(root, { stack, name }, output) {
  if (output.split("\n").length <= MAX_LINES) return undefined;
  const dir = path.join(stateDir(), `logs-${createHash("sha256").update(root).digest("hex").slice(0, 16)}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${stack}-${name}.log`.replace(/[^\w.-]+/g, "-"));
  writeFileSync(file, output + "\n");
  return file;
}

const clip = (text, log) => {
  const lines = text.split("\n");
  if (lines.length <= MAX_LINES) return text;
  const rest = `… ${lines.length - MAX_LINES} more lines${log ? `, full output in ${log}` : ""}`;
  return [...lines.slice(0, MAX_LINES), rest].join("\n");
};

export function formatResults(results, { strict = false } = {}) {
  const failed = results.filter((r) => r.status === "fail");
  const skipped = results.filter((r) => r.status === "skip");
  const passed = results.filter((r) => r.status === "pass");
  if (!results.length) return "skillz check: no checks for this project's stacks.";

  const counted = strict ? failed.length + skipped.length : failed.length;
  const lines = [
    counted
      ? `skillz check: ${counted} of ${results.length} checks failed.`
      : `skillz check: all ${passed.length} checks passed${skipped.length ? `, ${skipped.length} could not run` : ""}.`,
  ];
  for (const r of failed) {
    lines.push("", `✗ ${r.stack} · ${r.name} (${r.command})`);
    if (r.note) lines.push(`  ${r.note}`);
    if (r.output) lines.push(clip(r.output, r.log).replace(/^/gm, "  "));
    if (r.fix) lines.push(`  Fix: ${r.fix}`);
  }
  for (const r of skipped) lines.push(`${strict ? "✗" : "-"} ${r.stack} · ${r.name}: not run, ${r.note}`);
  for (const r of passed) lines.push(`✓ ${r.stack} · ${r.name}${r.note ? ` (${r.note})` : ""}`);
  return lines.join("\n");
}

export function exitCode(results, { strict = false } = {}) {
  return results.some((r) => r.status === "fail" || (strict && r.status === "skip")) ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const strict = argv.includes("--strict");
  const stacks = argv.flatMap((a, i) => (a === "--stack" && argv[i + 1] ? [argv[i + 1]] : []));
  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const results = await runChecks(root, stacks.length ? { stacks } : {});
  console.log(formatResults(results, { strict }));
  process.exit(exitCode(results, { strict }));
}
