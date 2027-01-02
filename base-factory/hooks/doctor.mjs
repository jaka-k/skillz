#!/usr/bin/env node
// Check that a skillz install is finished: goals and proof written, tool configs wired in.
// Used by `npx jaka-k/skillz doctor` and, in the project, by a SessionStart hook
// (`node .claude/hooks/doctor.mjs --hook`), so an unfinished setup shows up in every
// session instead of living only in the install output.
// No dependencies: this file is copied into projects as is.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ESLINT_CONFIGS = [
  "eslint.config.mjs",
  "eslint.config.js",
  "eslint.config.cjs",
  "eslint.config.ts",
  "eslint.config.mts",
];

const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : null);

// tsconfig allows comments and trailing commas; strip them before JSON.parse.
export function parseJsonc(text) {
  const noComments = text.replace(
    /("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (m, str) => str ?? "",
  );
  return JSON.parse(noComments.replace(/,(\s*[}\]])/g, "$1"));
}

const extendsSkillz = (ext) => {
  const list = Array.isArray(ext) ? ext : ext ? [ext] : [];
  return list.some(
    (e) =>
      typeof e === "string" &&
      e.replace(/^\.\//, "") === ".skillz/tsconfig.json",
  );
};

const ignoredInGit = (root, entry) => {
  const text = read(path.join(root, ".gitignore"));
  if (!text) return false;
  return text.split("\n").some((line) => {
    const l = line.trim().replace(/^\//, "").replace(/\/$/, "");
    return l === entry;
  });
};

/**
 * @returns {{ installed: boolean, checks: { ok: boolean, label: string, fix: string }[] }}
 */
export function runDoctor(root) {
  const stateText = read(path.join(root, ".claude", "skillz.json"));
  if (!stateText) return { installed: false, checks: [] };
  let state = {};
  try {
    state = JSON.parse(stateText);
  } catch {
    state = {};
  }
  const stacks = new Set(state.stacks ?? []);
  const pending = new Set(state.pending ?? []);
  const checks = [];
  const add = (ok, label, fix) => checks.push({ ok, label, fix });

  const filled = (rel) => Boolean(read(path.join(root, rel))?.trim());
  add(
    filled(".claude/skills/project-goals/GOALS.md"),
    "Project goals written (GOALS.md)",
    "run /project-goals with the user",
  );
  add(
    filled(".claude/skills/prove-it/PROOF.md"),
    "Proof recipe written (PROOF.md)",
    "run /prove-it's setup with the user",
  );

  if (stacks.has("typescript")) {
    const tsText = read(path.join(root, "tsconfig.json"));
    let tsOk = false;
    if (tsText) {
      try {
        tsOk = extendsSkillz(parseJsonc(tsText).extends);
      } catch {
        tsOk = false;
      }
    }
    add(
      tsOk,
      "tsconfig.json extends .skillz/tsconfig.json",
      "run /setup-validation (or reinstall with --with-setup)",
    );

    const eslintFile = ESLINT_CONFIGS.find((f) =>
      existsSync(path.join(root, f)),
    );
    const eslintOk = Boolean(
      eslintFile &&
      read(path.join(root, eslintFile))?.includes(".skillz/eslint.mjs"),
    );
    add(
      eslintOk,
      "ESLint config imports .skillz/eslint.mjs",
      eslintFile
        ? `import it in ${eslintFile} and spread it last`
        : "create eslint.config.mjs and import it",
    );

    let scripts = {};
    try {
      scripts =
        JSON.parse(read(path.join(root, "package.json")) ?? "{}").scripts ?? {};
    } catch {
      scripts = {};
    }
    const missing = ["lint", "typecheck", "lint:deps"].filter((s) => !scripts[s]);
    add(
      !missing.length,
      "package.json has lint, typecheck and lint:deps scripts",
      `add ${missing.join(" and ")}`,
    );
  }

  if (state.sharing === "team") {
    const ignored = [".skillz", ".claude"].filter((e) => ignoredInGit(root, e));
    add(
      !ignored.length,
      "Team install is not git-ignored",
      `remove ${ignored.join(" and ")} from .gitignore (the project's configs import .skillz/)`,
    );
  }

  if (existsSync(path.join(root, ".githooks", "pre-commit"))) {
    const hooksPath = spawnSync("git", ["config", "--get", "core.hooksPath"], { cwd: root, encoding: "utf8" }).stdout?.trim() ?? "";
    // Another hook manager (Husky) is fine when its pre-commit calls the checks.
    const other = hooksPath && hooksPath !== ".githooks" ? read(path.join(root, hooksPath, "pre-commit")) : null;
    add(
      hooksPath === ".githooks" || Boolean(other?.includes("check.mjs")),
      "git runs the pre-commit hook (core.hooksPath is .githooks)",
      "run git config core.hooksPath .githooks",
    );
  }

  if (pending.has("setup-validation")) {
    add(
      false,
      "setup-validation finished (duplicates, existing violations fixed, prove it bites)",
      "run /setup-validation; it removes itself from pending in .claude/skillz.json when done",
    );
  }

  return { installed: true, checks };
}

export function formatReport({ installed, checks }) {
  if (!installed)
    return "skillz is not installed here (no .claude/skillz.json).";
  const open = checks.filter((c) => !c.ok);
  if (!open.length) return "skillz setup complete.";
  return [
    `skillz setup incomplete: ${open.length} open item${open.length > 1 ? "s" : ""}.`,
    ...open.map((c) => `- ${c.label}: ${c.fix}`),
    "Finish these before other work, or tell the user why not.",
  ].join("\n");
}

// Run directly: as a hook (print only when something is open, never block) or as a check (exit 1 when open).
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const hook = process.argv.includes("--hook");
  const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const result = runDoctor(root);
  const open = result.checks.some((c) => !c.ok);
  if (hook) {
    if (result.installed && open) console.log(formatReport(result));
    process.exit(0);
  }
  console.log(formatReport(result));
  process.exit(result.installed && !open ? 0 : 1);
}
