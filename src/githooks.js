// Point git at the committed .githooks/ folder, so the pre-commit hook runs check.mjs.
// Never takes over another hook setup: Husky's hooks path or an existing .git/hooks/pre-commit
// is left alone and reported instead.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const HOOKS_DIR = ".githooks";
const SET = `git config core.hooksPath ${HOOKS_DIR}`;
const PREPARE = `${SET} || true`; // `|| true`: npm install must not fail where there is no .git (CI, tarballs)

const git = (root, args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });

/** @returns {{ done: string[], left: string[] }} */
export function setHooksPath(root, { sharing }) {
  const done = [];
  const left = [];

  if (git(root, ["rev-parse", "--git-dir"]).status !== 0) {
    left.push(`not a git repository yet: after git init, run ${SET}`);
    return { done, left };
  }

  const current = git(root, ["config", "--get", "core.hooksPath"]).stdout.trim();
  if (current === HOOKS_DIR) {
    done.push(`core.hooksPath already ${HOOKS_DIR}`);
  } else if (current) {
    left.push(`core.hooksPath is ${current} (another hook manager, such as Husky): call node .claude/hooks/check.mjs from its pre-commit`);
  } else {
    const own = path.resolve(root, git(root, ["rev-parse", "--git-path", "hooks/pre-commit"]).stdout.trim());
    if (existsSync(own)) {
      left.push(`.git/hooks/pre-commit exists and would stop running: move it into ${HOOKS_DIR}/pre-commit, then run ${SET}`);
    } else {
      git(root, ["config", "core.hooksPath", HOOKS_DIR]);
      done.push(`core.hooksPath set to ${HOOKS_DIR}`);
    }
  }

  // A team install is cloned by others: a prepare script sets the hooks path on their npm install.
  const pkgFile = path.join(root, "package.json");
  if (sharing === "team" && existsSync(pkgFile)) {
    const text = readFileSync(pkgFile, "utf8");
    const pkg = JSON.parse(text);
    const prepare = pkg.scripts?.prepare;
    if (!prepare) {
      pkg.scripts = { ...pkg.scripts, prepare: PREPARE };
      const indent = /^\{\n(\s+)"/.exec(text)?.[1] ?? "  ";
      writeFileSync(pkgFile, JSON.stringify(pkg, null, indent) + "\n");
      done.push(`package.json prepare script sets core.hooksPath for every clone`);
    } else if (!prepare.includes("core.hooksPath")) {
      left.push(`package.json already has a prepare script ("${prepare}"): add "${PREPARE}" to it so every clone runs the pre-commit hook`);
    }
  } else if (sharing === "team" && !left.length) {
    left.push(`tell the team to run ${SET} once after cloning (doctor reports it when it's missing)`);
  }

  return { done, left };
}
