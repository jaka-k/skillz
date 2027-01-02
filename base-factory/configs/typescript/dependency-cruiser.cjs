// Managed by skillz. Adapted from Matt Pocock's setup-ts-deep-modules
// (https://github.com/mattpocock/skills, MIT).
// @ts-check
//
// Each module is a DEEP MODULE: a lot of behaviour behind a small interface.
// Code outside a module imports only its ENTRY POINTS. Everything else in the
// module is private. A module's own files import each other freely.
//
// Configure it in package.json (no need to edit this file):
//   "skillz": {
//     "modules": ["src/packages/*"],   // globs; each match is one module root. `*` is one folder.
//     "entryPoints": ["index"]          // optional: only these root files are public
//   }
// - Flat packages folder:    "modules": ["src/packages/*"]  (every file at a package root is public)
// - Component folders, as on the Node.js website (components/Common/Button/index.tsx):
//                            "modules": ["components/*/*"], "entryPoints": ["index"]
// - "packagesRoot": "src/packages" still works and means "modules": ["src/packages/*"].
// Import cycles fail everywhere, with or without modules.

const path = require("node:path");
const { readFileSync } = require("node:fs");

/** @returns {{ modules?: string[], entryPoints?: string[], packagesRoot?: string }} */
function settings() {
  try {
    return JSON.parse(readFileSync(path.resolve("package.json"), "utf8")).skillz ?? {};
  } catch {
    return {};
  }
}

const cfg = settings();
const MODULES = cfg.modules ?? (cfg.packagesRoot ? [`${cfg.packagesRoot}/*`] : ["src/packages/*"]);
const ENTRY_POINTS = cfg.entryPoints ?? null;

// --- derived patterns (no need to edit) -------------------------------------
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** `*` matches within one folder name: `*` is any folder, `ui-*` any folder starting with ui-. */
const globToRegex = (glob) =>
  glob
    .replace(/\/+$/, "")
    .split("/")
    .map((seg) => {
      if (seg.includes("**")) throw new Error(`skillz.modules: "${glob}" uses **; write one * per folder, such as components/*/*`);
      return seg === "*" ? "[^/]+" : seg.split("*").map(escape).join("[^/]*");
    })
    .join("/");

/** Any module root. Group 1 is the root, for same-module checks (`$1`). */
const MODULE = `(${MODULES.map(globToRegex).join("|")})`;
const ANY_MODULE = `(?:${MODULES.map(globToRegex).join("|")})`;
/** A public file at a module root: any root file, or only the named entry points. */
const ENTRY_FILE = ENTRY_POINTS ? `(?:${ENTRY_POINTS.map(escape).join("|")})\\.[cm]?[jt]sx?` : "[^/]+";
/** A module's private internals: anything in it that is not a public root file. */
const INTERNALS = `^${ANY_MODULE}/(?!${ENTRY_FILE}$).+`;
const TESTS = `^${ANY_MODULE}/tests/`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "entry-points-only-from-outside",
      comment: "Code outside a module imports only its entry points, never its internals.",
      severity: "error",
      from: { pathNot: `^${ANY_MODULE}/` },
      to: { path: INTERNALS },
    },
    {
      name: "entry-points-only-across-modules",
      comment: "A module's own files import each other freely, but reach other modules only through their entry points.",
      severity: "error",
      from: { path: `^${MODULE}/`, pathNot: TESTS },
      to: { path: INTERNALS, pathNot: "^$1/" },
    },
    {
      name: "tests-through-entry-points",
      comment:
        "A module's tests use it through its entry points like everyone else: they import entry points and their own tests/ fixtures, never internals, not even their own.",
      severity: "error",
      from: { path: `^${MODULE}/tests/` },
      to: { path: INTERNALS, pathNot: "^$1/tests/" },
    },
    {
      name: "tests-folder-is-private",
      comment: "A module's tests/ folder is reachable only from tests: nothing else imports fixtures.",
      severity: "error",
      from: { pathNot: TESTS },
      to: { path: TESTS },
    },
    {
      name: "no-circular",
      comment: "No dependency cycles.",
      severity: "error",
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },

    // --- Layering (optional, off by default) ----------------------------------
    // Entry points control HOW you import. Layering controls WHICH modules may
    // depend on which, e.g.:
    // { name: "ui-may-not-depend-on-billing", severity: "error",
    //   from: { path: "^src/packages/ui/" }, to: { path: "^src/packages/billing/" } },

    // --- Hygiene (optional, off by default) -----------------------------------
    // Turn these on once the project's entry points are known; list route
    // files, scripts and configs in pathNot so they don't count as orphans.
    // { name: "no-orphans", comment: "Files nobody imports are dead code.", severity: "error",
    //   from: { orphan: true, pathNot: ["^app/", "\\.d\\.ts$", "\\.(test|spec)\\.[jt]sx?$"] }, to: {} },
    // { name: "not-to-dev-dependency", comment: "Production code may not import devDependencies.", severity: "error",
    //   from: { pathNot: "\\.(test|spec)\\.[jt]sx?$" }, to: { dependencyTypes: ["npm-dev"], dependencyTypesNot: ["type-only"] } },
  ],
  options: {
    // Dependencies and dot-folders (.skillz, .next, .git) anywhere, build output at the root.
    exclude: { path: "(^|/)(node_modules|\\.[^/]+)/|^(dist|build|out|coverage)/" },
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".js", ".jsx", ".json"],
    },
  },
};
