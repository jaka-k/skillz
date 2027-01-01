#!/usr/bin/env node
// PostToolUse hook: lint the file Claude just edited and send the errors back to Claude.
// Exit 2 with the linter output on stderr makes Claude see it and fix it.
// Exit 0 when the file is clean, has no linter, or the linter isn't installed.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const input = JSON.parse(await new Response(process.stdin).text());
const file = input?.tool_input?.file_path;
if (!file || !existsSync(file)) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
// Only lint files inside this project: another repo has its own linters and configs.
const rel = path.relative(root, path.resolve(file));
if (rel.startsWith("..") || path.isAbsolute(rel)) process.exit(0);
const localBin = (name) => path.join(root, "node_modules", ".bin", name);
const onPath = (name) => spawnSync("which", [name]).status === 0;
const dirOf = (f) => "./" + path.relative(root, path.dirname(f));

// One entry per language: which files, which linter, how to call it.
// `format` (optional) is [formatter, args]. It rewrites the file first, so lint never fails on formatting.
const linters = [
  {
    ext: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"],
    format: (f) => [localBin("prettier"), ["--write", "--log-level", "silent", f]],
    bin: () => localBin("eslint"),
    args: (f) => [f],
  },
  { ext: [".py"], format: (f) => ["ruff", ["format", "--quiet", f]], bin: () => "ruff", args: (f) => ["check", f] },
  { ext: [".go"], bin: () => "golangci-lint", args: (f) => ["run", dirOf(f)] },
  { ext: [".kt", ".kts"], bin: () => "ktlint", args: (f) => [f] },
];

const linter = linters.find((l) => l.ext.includes(path.extname(file)));
if (!linter) process.exit(0);

const installed = (b) => (path.isAbsolute(b) ? existsSync(b) : onPath(b));

if (linter.format) {
  const [formatter, formatArgs] = linter.format(file);
  if (installed(formatter)) spawnSync(formatter, formatArgs, { cwd: root, timeout: 60_000 });
}

const bin = linter.bin();
if (!installed(bin)) process.exit(0);

const run = spawnSync(bin, linter.args(file), { cwd: root, encoding: "utf8", timeout: 60_000 });
if (run.status === 0) process.exit(0);

process.stderr.write(`Lint errors in ${path.relative(root, file)}. Fix them:\n${run.stdout}${run.stderr}`);
process.exit(2);
