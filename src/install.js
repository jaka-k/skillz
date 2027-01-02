// Write the planned files into a project, merge the hook into Claude Code
// settings, and remember what was installed so a re-run updates safely.

import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const STATE_FILE = path.join(".claude", "skillz.json");

const sha = (text) => createHash("sha256").update(text).digest("hex");

export function loadState(root) {
  const file = path.join(root, STATE_FILE);
  if (!existsSync(file)) return { files: {} };
  try {
    return { files: {}, ...JSON.parse(readFileSync(file, "utf8")) };
  } catch {
    return { files: {} };
  }
}

// Sort each planned file into: new, unchanged, update (we wrote it, untouched since)
// or modified (someone changed it after we wrote it, or it was there before us).
export function classify(root, files, state) {
  return files.map((file) => {
    const full = path.join(root, file.target);
    if (!existsSync(full)) return { ...file, status: "new" };
    const current = readFileSync(full, "utf8");
    if (current === file.content) return { ...file, status: "unchanged" };
    if (state.files[file.target] === sha(current)) return { ...file, status: "update" };
    return { ...file, status: "modified" };
  });
}

export function writeFiles(root, files) {
  for (const file of files) {
    const full = path.join(root, file.target);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, file.content);
    if (file.mode) chmodSync(full, file.mode);
  }
}

// Add each hook group unless a hook with the same command is already there.
export function mergeHooks(existing, ours) {
  const merged = structuredClone(existing);
  merged.hooks ??= {};
  let added = 0;
  for (const [event, groups] of Object.entries(ours.hooks)) {
    merged.hooks[event] ??= [];
    const commands = new Set(merged.hooks[event].flatMap((g) => (g.hooks ?? []).map((h) => h.command)));
    for (const group of groups) {
      if (group.hooks.every((h) => commands.has(h.command))) continue;
      merged.hooks[event].push(group);
      added++;
    }
  }
  return { merged, added };
}

export function installHooks(root, ours, { sharing }) {
  const file = path.join(root, ".claude", sharing === "personal" ? "settings.local.json" : "settings.json");
  let existing = {};
  if (existsSync(file)) {
    try {
      existing = JSON.parse(readFileSync(file, "utf8"));
    } catch (err) {
      return { file, added: 0, error: `could not parse ${path.relative(root, file)}: ${err.message}` };
    }
  }
  const { merged, added } = mergeHooks(existing, ours);
  if (added) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(merged, null, 2) + "\n");
  }
  return { file, added };
}

// Personal installs stay out of git: ignore exactly what we wrote, nothing the team owns.
export function ignorePaths(root, files) {
  const entries = new Set([STATE_FILE, path.join(".claude", "settings.local.json")]);
  for (const file of files) {
    entries.add(file.kind === "skill" ? path.join(".claude", "skills", file.group) + "/" : file.target);
  }
  const gitignore = path.join(root, ".gitignore");
  const current = existsSync(gitignore) ? readFileSync(gitignore, "utf8") : "";
  const lines = new Set(current.split("\n").map((l) => l.trim()));
  const missing = [...entries].filter((e) => !lines.has(e));
  if (!missing.length) return 0;
  const sep = !current ? "" : current.endsWith("\n") ? "\n" : "\n\n";
  const block = `${sep}# skillz (personal install)\n${missing.join("\n")}\n`;
  writeFileSync(gitignore, current + block);
  return missing.length;
}

export function saveState(root, { files, stacks, servers, sharing, version, pending = [] }) {
  const state = loadState(root);
  for (const file of files) state.files[file.target] = sha(file.content);
  Object.assign(state, {
    version,
    sharing,
    stacks: [...stacks],
    servers: [...servers],
    pending: [...new Set([...(state.pending ?? []), ...pending])],
    installedAt: new Date().toISOString(),
  });
  const full = path.join(root, STATE_FILE);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, JSON.stringify(state, null, 2) + "\n");
}
