// Runs the shipped dependency-cruiser config with real dependency-cruiser against small projects.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG = path.join(ROOT, "base-factory", "configs", "typescript", "dependency-cruiser.cjs");
const DEPCRUISE = path.join(ROOT, "node_modules", ".bin", "depcruise");

const TSCONFIG = JSON.stringify({ compilerOptions: { module: "esnext", moduleResolution: "bundler", jsx: "preserve", strict: true } });

// Returns the violations as "rule: from -> to", sorted.
function cruise(files, skillz) {
  const root = mkdtempSync(path.join(tmpdir(), "skillz-depcruise-"));
  const all = { "tsconfig.json": TSCONFIG, "package.json": JSON.stringify(skillz ? { skillz } : {}), ...files };
  for (const [name, content] of Object.entries(all)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  mkdirSync(path.join(root, ".skillz"));
  copyFileSync(CONFIG, path.join(root, ".skillz", "dependency-cruiser.cjs"));
  const r = spawnSync(DEPCRUISE, [".", "--config", ".skillz/dependency-cruiser.cjs", "--output-type", "json"], { cwd: root, encoding: "utf8" });
  assert.ok(r.stdout.startsWith("{"), `depcruise did not run:\n${r.stderr}`);
  const { summary, modules } = JSON.parse(r.stdout);
  const cruised = modules.filter((m) => !m.coreModule && !m.couldNotResolve).map((m) => m.source).sort();
  const sources = Object.keys(files).filter((f) => /\.(ts|tsx)$/.test(f) && !/^\.next\//.test(f)).sort();
  assert.deepEqual(cruised, sources, "cruises exactly the project's source files");
  return summary.violations.map((v) => `${v.rule.name}: ${v.from} -> ${v.to}`).sort();
}

test("a flat packages folder: outside code uses entry points, never a package's subfolders", () => {
  const files = {
    "app/main.ts": 'import { total } from "../src/packages/billing/index";\nimport { tax } from "../src/packages/billing/lib/tax";\nexport const x = total + tax;\n',
    "src/packages/billing/index.ts": 'export { tax as total } from "./lib/tax";\n',
    "src/packages/billing/lib/tax.ts": "export const tax = 1;\n",
  };
  assert.deepEqual(cruise(files, { packagesRoot: "src/packages" }), [
    "entry-points-only-from-outside: app/main.ts -> src/packages/billing/lib/tax.ts",
  ]);
});

test("import cycles fail in every project, even with no modules configured", () => {
  const files = {
    "lib/a.ts": 'import { b } from "./b";\nexport const a = () => b;\n',
    "lib/b.ts": 'import { a } from "./a";\nexport const b = () => a;\n',
  };
  assert.deepEqual(cruise(files), ["no-circular: lib/a.ts -> lib/b.ts"]);
});

test("component folders (Node.js website layout): only index is public, the component's own files import each other freely", () => {
  const files = {
    "app/page.tsx": 'import Button from "../components/Common/Button/index";\nimport Icon from "../components/Common/Button/Icon";\nexport default [Button, Icon];\n',
    "components/Common/Button/index.tsx": 'import Icon from "./Icon";\nexport default Icon;\n',
    "components/Common/Button/Icon.tsx": "export default 1;\n",
    "components/Blog/Card/index.tsx": 'import Icon from "../../Common/Button/Icon";\nimport Button from "../../Common/Button/index";\nexport default [Icon, Button];\n',
  };
  assert.deepEqual(cruise(files, { modules: ["components/*/*"], entryPoints: ["index"] }), [
    "entry-points-only-across-modules: components/Blog/Card/index.tsx -> components/Common/Button/Icon.tsx",
    "entry-points-only-from-outside: app/page.tsx -> components/Common/Button/Icon.tsx",
  ]);
});

test("several module folders can be listed at once", () => {
  const files = {
    "app/page.tsx": 'import a from "../ui/Common/Button/Icon";\nimport b from "../src/packages/billing/lib/tax";\nexport default [a, b];\n',
    "ui/Common/Button/index.tsx": "export default 1;\n",
    "ui/Common/Button/Icon.tsx": "export default 1;\n",
    "src/packages/billing/index.ts": "export const x = 1;\n",
    "src/packages/billing/lib/tax.ts": "export default 1;\n",
  };
  assert.deepEqual(cruise(files, { modules: ["ui/Common/*", "src/packages/*"], entryPoints: ["index"] }), [
    "entry-points-only-from-outside: app/page.tsx -> src/packages/billing/lib/tax.ts",
    "entry-points-only-from-outside: app/page.tsx -> ui/Common/Button/Icon.tsx",
  ]);
});

test("a module's tests/ folder: tests go through entry points, and nothing else imports fixtures", () => {
  const files = {
    "src/packages/billing/index.ts": 'export { tax } from "./lib/tax";\n',
    "src/packages/billing/lib/tax.ts": "export const tax = 1;\n",
    "src/packages/billing/tests/tax.test.ts": 'import { tax } from "../index";\nimport { tax as t } from "../lib/tax";\nimport { fixture } from "./fixture";\nexport const x = [tax, t, fixture];\n',
    "src/packages/billing/tests/fixture.ts": "export const fixture = 1;\n",
    "app/main.ts": 'import { fixture } from "../src/packages/billing/tests/fixture";\nexport const y = fixture;\n',
  };
  assert.deepEqual(cruise(files, { packagesRoot: "src/packages" }), [
    "entry-points-only-from-outside: app/main.ts -> src/packages/billing/tests/fixture.ts",
    "tests-folder-is-private: app/main.ts -> src/packages/billing/tests/fixture.ts",
    "tests-through-entry-points: src/packages/billing/tests/tax.test.ts -> src/packages/billing/lib/tax.ts",
  ]);
});

test("build output and dependencies are not checked", () => {
  const files = {
    "lib/ok.ts": "export const ok = 1;\n",
    ".next/server/a.ts": 'import { b } from "./b";\nexport const a = b;\n',
    ".next/server/b.ts": 'import { a } from "./a";\nexport const b = a;\n',
  };
  assert.deepEqual(cruise(files), []);
});

test("a * inside a folder name matches part of it; source folders named build/ are still checked", () => {
  const files = {
    "app/main.ts": 'import a from "../packages/ui-kit/lib/a";\nimport b from "../src/build/b";\nexport default [a, b];\n',
    "packages/ui-kit/index.ts": "export const x = 1;\n",
    "packages/ui-kit/lib/a.ts": "export default 1;\n",
    "src/build/b.ts": "export default 1;\n",
  };
  assert.deepEqual(cruise(files, { modules: ["packages/ui-*"] }), [
    "entry-points-only-from-outside: app/main.ts -> packages/ui-kit/lib/a.ts",
  ]);
});

test("** in skillz.modules fails with a message that says what to write instead", () => {
  const root = mkdtempSync(path.join(tmpdir(), "skillz-depcruise-"));
  writeFileSync(path.join(root, "package.json"), JSON.stringify({ skillz: { modules: ["components/**"] } }));
  const r = spawnSync("node", ["-e", `require(${JSON.stringify(CONFIG)})`], { cwd: root, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /skillz\.modules.*one \* per folder/);
});
