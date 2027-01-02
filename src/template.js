// Read the base factory that ships with this package and turn it into the
// list of files a project should receive.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STACKS } from "./detect.js";

export const BASE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "base-factory");

const listFiles = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === ".DS_Store") return [];
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });

// A skill is any top-level folder with a SKILL.md.
export function listSkills(baseDir = BASE_DIR) {
  return readdirSync(baseDir)
    .filter((name) => existsSync(path.join(baseDir, name, "SKILL.md")))
    .sort();
}

// A "## Servers" section is kept only for stacks that run a server.
export function renderRule(content, { server }) {
  if (server) return content;
  return content.replace(/^## Servers\n[\s\S]*?(?=^## |(?![\s\S]))/m, "").replace(/\n{3,}/g, "\n\n");
}

// Every file to write, as { target (relative to the project), content }.
export function planFiles({ stacks, servers, baseDir = BASE_DIR }) {
  const files = [];

  for (const skill of listSkills(baseDir)) {
    for (const file of listFiles(path.join(baseDir, skill))) {
      files.push({
        kind: "skill",
        group: skill,
        target: path.join(".claude", "skills", path.relative(baseDir, file)),
        content: readFileSync(file, "utf8"),
      });
    }
  }

  for (const id of stacks) {
    const rule = STACKS[id].rule;
    const content = readFileSync(path.join(baseDir, "rules", rule), "utf8");
    files.push({
      kind: "rule",
      group: id,
      target: path.join(".claude", "rules", rule),
      content: renderRule(content, { server: servers.has(id) }),
    });
  }

  // Boilerplate tool configs per stack. The setup-validation skill wires them into the project's own configs.
  for (const id of stacks) {
    const dir = path.join(baseDir, "configs", id);
    if (!existsSync(dir)) continue;
    for (const file of listFiles(dir)) {
      files.push({
        kind: "config",
        group: id,
        target: path.join(".skillz", path.relative(dir, file)),
        content: readFileSync(file, "utf8"),
      });
    }
  }

  for (const hook of ["lint", "doctor", "check", "stop"]) {
    files.push({
      kind: "hook",
      group: hook,
      target: path.join(".claude", "hooks", `${hook}.mjs`),
      content: readFileSync(path.join(baseDir, "hooks", `${hook}.mjs`), "utf8"),
    });
  }

  // The git pre-commit hook. git only runs it when it is executable.
  files.push({
    kind: "githook",
    group: "pre-commit",
    target: path.join(".githooks", "pre-commit"),
    content: readFileSync(path.join(baseDir, "githooks", "pre-commit"), "utf8"),
    mode: 0o755,
  });

  return files;
}

export function hookSettings(baseDir = BASE_DIR) {
  return JSON.parse(readFileSync(path.join(baseDir, "hooks", "settings.json"), "utf8"));
}
