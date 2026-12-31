// Find out what kind of project lives in `root`: which languages and frameworks,
// and which of them run a server. Each finding carries the evidence that produced it.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export const STACKS = {
  typescript: { label: "TypeScript", rule: "typescript.md" },
  react: { label: "React", rule: "react.md" },
  nextjs: { label: "Next.js", rule: "nextjs.md" },
  go: { label: "Go", rule: "go.md" },
  python: { label: "Python", rule: "python.md" },
  kotlin: { label: "Kotlin", rule: "kotlin.md" },
};

const IGNORED_DIRS = new Set(["node_modules", ".git", "vendor", "dist", "build", ".next", "venv", ".venv", "__pycache__", "target"]);

const read = (root, file) => {
  const p = path.join(root, file);
  return existsSync(p) ? readFileSync(p, "utf8") : null;
};

const firstExisting = (root, files) => files.find((f) => existsSync(path.join(root, f)));

// Walk the tree for files matching `test`, skipping dependency and build folders.
function findFiles(root, test, limit = 2000) {
  const found = [];
  const stack = [root];
  let seen = 0;
  while (stack.length && seen < limit) {
    const dir = stack.pop();
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith(".")) stack.push(path.join(dir, entry.name));
      } else if (++seen <= limit && test(entry.name, dir)) {
        found.push(path.join(dir, entry.name));
      }
    }
  }
  return found;
}

function packageDeps(root) {
  const raw = read(root, "package.json");
  if (!raw) return null;
  try {
    const pkg = JSON.parse(raw);
    return { ...pkg.dependencies, ...pkg.devDependencies };
  } catch {
    return {};
  }
}

export function detectStack(root) {
  const stacks = new Map(); // id -> evidence
  const servers = new Map(); // id -> evidence

  // JavaScript and TypeScript
  const deps = packageDeps(root);
  const nextConfig = firstExisting(root, ["next.config.js", "next.config.mjs", "next.config.ts", "next.config.cjs"]);
  if (nextConfig || deps?.next) stacks.set("nextjs", nextConfig ?? "next in package.json");
  if (deps?.react) stacks.set("react", "react in package.json");
  if (existsSync(path.join(root, "tsconfig.json"))) stacks.set("typescript", "tsconfig.json");
  else if (deps?.typescript) stacks.set("typescript", "typescript in package.json");

  const nodeServer = ["express", "fastify", "koa", "hono", "@nestjs/core", "@hapi/hapi"].find((d) => deps?.[d]);
  if (nodeServer && stacks.has("typescript")) servers.set("typescript", `${nodeServer} in package.json`);
  if (stacks.has("nextjs")) {
    const apiDir = firstExisting(root, ["pages/api", "src/pages/api"]);
    const routeFile = findFiles(root, (name) => /^route\.(ts|js|tsx|jsx)$/.test(name))[0];
    if (apiDir || routeFile) servers.set("nextjs", apiDir ?? path.relative(root, routeFile));
  }

  // Go
  const goMod = read(root, "go.mod");
  if (goMod !== null) {
    stacks.set("go", "go.mod");
    const framework = ["gin-gonic/gin", "labstack/echo", "go-chi/chi", "gofiber/fiber", "gorilla/mux"].find((f) => goMod.includes(f));
    if (framework) servers.set("go", `${framework} in go.mod`);
    else {
      const httpFile = findFiles(root, (name) => name.endsWith(".go")).find((f) => readFileSync(f, "utf8").includes('"net/http"'));
      if (httpFile) servers.set("go", `net/http in ${path.relative(root, httpFile)}`);
    }
  }

  // Python
  const pyFile = firstExisting(root, ["pyproject.toml", "requirements.txt", "setup.py", "Pipfile"]);
  if (pyFile) {
    stacks.set("python", pyFile);
    const manifests = ["pyproject.toml", "requirements.txt", "Pipfile"].map((f) => read(root, f) ?? "").join("\n").toLowerCase();
    const framework = ["fastapi", "flask", "django", "starlette", "aiohttp", "litestar"].find((f) => manifests.includes(f));
    if (framework) servers.set("python", `${framework} in ${pyFile}`);
  }

  // Kotlin
  const gradle = ["build.gradle.kts", "build.gradle", "pom.xml"].map((f) => [f, read(root, f)]).filter(([, c]) => c !== null);
  const kotlinBuild = gradle.find(([f, c]) => f.endsWith(".kts") || /kotlin/i.test(c));
  if (kotlinBuild) {
    stacks.set("kotlin", kotlinBuild[0]);
    const build = gradle.map(([, c]) => c).join("\n").toLowerCase();
    const framework = ["ktor", "spring-boot", "micronaut", "http4k"].find((f) => build.includes(f));
    if (framework) servers.set("kotlin", `${framework} in ${kotlinBuild[0]}`);
  }

  return { stacks, servers };
}
