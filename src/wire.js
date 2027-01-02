// `--with-setup-validation`: the mechanical part of the setup-validation skill.
// It wires .skillz/ into the project's own configs where that is a safe text edit,
// and reports everything it left for the agent (duplicates with different values,
// files it can't edit safely, existing violations, proving each rule bites).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseJsonc } from "../base-factory/hooks/doctor.mjs";

const SKILLZ_TSCONFIG = "./.skillz/tsconfig.json";
const ESLINT_CONFIGS = ["eslint.config.mjs", "eslint.config.js", "eslint.config.ts", "eslint.config.mts"];
const SCRIPTS = {
  lint: "eslint --max-warnings 0",
  typecheck: "tsc --noEmit",
  "lint:deps": "depcruise . --config .skillz/dependency-cruiser.cjs",
};

const isSkillz = (e) => typeof e === "string" && e.replace(/^\.\//, "") === ".skillz/tsconfig.json";

// Returns { done: string[], left: string[] }.
export function wireTsconfig(root) {
  const file = path.join(root, "tsconfig.json");
  if (!existsSync(file)) return { done: [], left: ["tsconfig.json is missing: create it, extending ./.skillz/tsconfig.json"] };
  const text = readFileSync(file, "utf8");
  let config;
  try {
    config = parseJsonc(text);
  } catch (err) {
    return { done: [], left: [`tsconfig.json could not be parsed (${err.message}): wire it by hand`] };
  }
  const list = Array.isArray(config.extends) ? config.extends : config.extends ? [config.extends] : [];
  if (list.some(isSkillz)) return { done: ["tsconfig.json already extends .skillz/tsconfig.json"], left: [] };
  // Rewriting the file drops comments, so only edit plain JSON.
  let plain = true;
  try {
    JSON.parse(text);
  } catch {
    plain = false;
  }
  if (!plain) return { done: [], left: ["tsconfig.json has comments or trailing commas: add ./.skillz/tsconfig.json as the last extends entry by hand"] };

  const done = [];
  const left = [];
  const next = { extends: list.length ? [...list, SKILLZ_TSCONFIG] : SKILLZ_TSCONFIG };
  for (const [key, value] of Object.entries(config)) if (key !== "extends") next[key] = value;
  const options = next.compilerOptions ?? {};
  for (const opt of ["strict", "noUncheckedIndexedAccess"]) {
    if (options[opt] === true) {
      delete options[opt];
      done.push(`removed ${opt} from tsconfig.json (it now comes from .skillz)`);
    } else if (options[opt] === false) {
      left.push(`tsconfig.json sets ${opt}: false, which overrides skillz: ask the user which wins`);
    }
  }
  writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
  done.unshift(`tsconfig.json extends ${SKILLZ_TSCONFIG}`);
  return { done, left };
}

// Insert the import and `...skillz` as the last entry of the exported config array.
export function wireEslint(root) {
  const name = ESLINT_CONFIGS.find((f) => existsSync(path.join(root, f)));
  if (!name) return { done: [], left: ["no flat ESLint config (eslint.config.mjs): create one that spreads ./.skillz/eslint.mjs last"] };
  const file = path.join(root, name);
  const text = readFileSync(file, "utf8");
  if (text.includes(".skillz/eslint.mjs")) return { done: [`${name} already imports .skillz/eslint.mjs`], left: [] };

  // The array handed to defineConfig / tseslint.config / export default: find its closing bracket.
  const opener = [/defineConfig\(\s*\[/, /tseslint\.config\(\s*\[?/, /export\s+default\s+\[/, /=\s*\[/].map((re) => re.exec(text)).find(Boolean);
  const close = opener ? text.lastIndexOf("]") : -1;
  const lastImport = [...text.matchAll(/^import .*;?$/gm)].pop();
  if (!opener || close < opener.index || !lastImport) {
    return { done: [], left: [`${name} has a shape skillz can't edit safely: import ./.skillz/eslint.mjs and spread it last by hand`] };
  }
  const before = text.slice(0, close).replace(/\s+$/, "");
  const sep = before.endsWith(",") || before.endsWith("[") ? "" : ",";
  let out = `${before}${sep}\n  ...skillz\n${text.slice(close)}`;
  const at = lastImport.index + lastImport[0].length;
  out = `${out.slice(0, at)}\nimport skillz from "./.skillz/eslint.mjs";${out.slice(at)}`;
  writeFileSync(file, out);
  return {
    done: [`${name} imports ./.skillz/eslint.mjs and spreads it last`],
    left: [`check ${name} for rules skillz also sets (no-explicit-any, no-restricted-syntax …): see setup-validation/typescript.md`],
  };
}

export function wireScripts(root) {
  const file = path.join(root, "package.json");
  if (!existsSync(file)) return { done: [], left: [] };
  const text = readFileSync(file, "utf8");
  const pkg = JSON.parse(text);
  pkg.scripts ??= {};
  const added = Object.entries(SCRIPTS).filter(([k]) => !pkg.scripts[k]);
  if (!added.length) return { done: [], left: [] };
  for (const [k, v] of added) pkg.scripts[k] = v;
  const indent = /^\{\n(\s+)"/.exec(text)?.[1] ?? "  ";
  writeFileSync(file, JSON.stringify(pkg, null, indent) + "\n");
  return { done: [`package.json scripts: ${added.map(([k, v]) => `${k} ("${v}")`).join(", ")}`], left: [] };
}

export function missingDevDependencies(root) {
  const file = path.join(root, "package.json");
  if (!existsSync(file)) return [];
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  const have = { ...pkg.dependencies, ...pkg.devDependencies };
  return ["typescript", "eslint", "typescript-eslint", "prettier", "dependency-cruiser"].filter((d) => !have[d]);
}

// Wire every stack that has a mechanical part. Only TypeScript so far.
export function wireStacks(root, stacks) {
  const done = [];
  const left = [];
  if (stacks.has("typescript")) {
    for (const step of [wireTsconfig, wireEslint, wireScripts]) {
      const r = step(root);
      done.push(...r.done);
      left.push(...r.left);
    }
    left.push("dependency-cruiser already fails on import cycles; ask the user which folders hold modules and set package.json skillz.modules (setup-validation/typescript.md)");
    const deps = missingDevDependencies(root);
    if (deps.length) left.push(`install dev dependencies: ${deps.join(", ")}`);
  }
  left.push("duplicates, fixing existing violations and proving each rule bites: run /setup-validation");
  return { done, left };
}
