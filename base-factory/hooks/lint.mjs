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
const localBin = (name) => path.join(root, "node_modules", ".bin", name);
const onPath = (name) => spawnSync("which", [name]).status === 0;
const dirOf = (f) => "./" + path.relative(root, path.dirname(f));

// One entry per language: which files, which linter, how to call it.
// `format` (optional) rewrites the file first, so lint never fails on formatting.
const linters = [
  { ext: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"], bin: () => localBin("eslint"), args: (f) => [f] },
  { ext: [".py"], bin: () => "ruff", format: (f) => ["format", "--quiet", f], args: (f) => ["check", f] },
  { ext: [".go"], bin: () => "golangci-lint", args: (f) => ["run", dirOf(f)] },
  { ext: [".kt", ".kts"], bin: () => "ktlint", args: (f) => [f] },
];

const linter = linters.find((l) => l.ext.includes(path.extname(file)));
if (!linter) process.exit(0);

const bin = linter.bin();
const installed = path.isAbsolute(bin) ? existsSync(bin) : onPath(bin);
if (!installed) process.exit(0);

if (linter.format) spawnSync(bin, linter.format(file), { cwd: root, timeout: 60_000 });

const run = spawnSync(bin, linter.args(file), { cwd: root, encoding: "utf8", timeout: 60_000 });
if (run.status === 0) process.exit(0);

process.stderr.write(`Lint errors in ${path.relative(root, file)}. Fix them:\n${run.stdout}${run.stderr}`);
process.exit(2);
