#!/usr/bin/env node
// Install the base factory into the project in the current directory.

import * as p from "@clack/prompts";
import pc from "picocolors";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { banner } from "../src/banner.js";
import { STACKS, detectStack } from "../src/detect.js";
import { classify, installHooks, ignorePaths, loadState, saveState, writeFiles } from "../src/install.js";
import { hookSettings, listSkills, planFiles } from "../src/template.js";
import { agentBrief } from "../src/brief.js";
import { wireStacks } from "../src/wire.js";
import { setHooksPath } from "../src/githooks.js";
import { formatReport, runDoctor } from "../base-factory/hooks/doctor.mjs";

const pkg = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"));

const HELP = `
Usage: npx jaka-k/skillz [options]
       npx jaka-k/skillz doctor    check that the install is finished

Run it in the root of a project. It detects the stack and installs the base
factory into .claude/: skills, language rules and the lint hook.

Options
  -y, --yes        accept the detected stack and defaults, no questions
      --dry-run    show what would change, write nothing
      --personal   keep the install out of git (settings.local.json, .gitignore)
      --team       commit the install with the repo (default)
      --dir <path> install into another directory
      --no-claude  don't offer to start Claude afterwards
      --with-setup-validation
                   also wire .skillz/ into tsconfig.json, the ESLint config and
                   package.json scripts; the agent still checks duplicates,
                   existing violations and that each rule bites
  -h, --help       show this help
`;

function parseArgs(argv) {
  const opts = { yes: false, dryRun: false, sharing: null, dir: process.cwd(), claude: true, wire: false, command: "install" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-y" || a === "--yes") opts.yes = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--personal") opts.sharing = "personal";
    else if (a === "--team") opts.sharing = "team";
    else if (a === "--no-claude") opts.claude = false;
    else if (a === "--with-setup-validation") opts.wire = true;
    else if (a === "doctor" && i === 0) opts.command = "doctor";
    else if (a === "--dir") opts.dir = path.resolve(argv[++i] ?? ".");
    else if (a === "-h" || a === "--help") opts.help = true;
    else throw new Error(`unknown option: ${a}`);
  }
  return opts;
}

const interactive = (opts) => !opts.yes && process.stdin.isTTY && process.stdout.isTTY;

function bail(value) {
  if (p.isCancel(value)) {
    p.cancel("Nothing was installed.");
    process.exit(0);
  }
  return value;
}

// Keep a spinner visible long enough to read when someone is watching.
async function step(opts, start, run) {
  const s = p.spinner();
  s.start(start);
  const began = Date.now();
  const done = await run();
  if (interactive(opts)) await sleep(Math.max(0, 350 - (Date.now() - began)));
  s.stop(done);
}

const onPath = (bin) => spawnSync("which", [bin], { stdio: "ignore" }).status === 0;

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return console.log(HELP);
  if (opts.command === "doctor") {
    const result = runDoctor(opts.dir);
    console.log(formatReport(result));
    process.exit(result.installed && result.checks.every((c) => c.ok) ? 0 : 1);
  }

  const root = opts.dir;
  const ask = interactive(opts);
  console.log(banner(pkg.version));
  p.intro(pc.inverse(" skillz ") + pc.dim(`  ${root}`));

  // 1. Detect
  let found;
  await step(opts, "Scanning the project", async () => {
    found = detectStack(root);
    return found.stacks.size ? `Found ${found.stacks.size} stack${found.stacks.size > 1 ? "s" : ""}` : "No known stack found";
  });

  if (found.stacks.size) {
    const lines = [...found.stacks].map(([id, why]) => {
      const server = found.servers.get(id);
      return `${pc.green("●")} ${STACKS[id].label.padEnd(11)} ${pc.dim(why)}${server ? pc.cyan(`  server: ${server}`) : ""}`;
    });
    p.note(lines.join("\n"), "Detected");
  } else {
    p.log.warn("No Next.js, React, TypeScript, Go, Python or Kotlin markers in this directory.");
  }

  // 2. Confirm stacks and servers
  let stacks = new Set(found.stacks.keys());
  let servers = new Set(found.servers.keys());
  const state = loadState(root);

  if (ask) {
    stacks = new Set(
      bail(
        await p.multiselect({
          message: "Which language rules should be installed?",
          options: Object.entries(STACKS).map(([id, s]) => ({ value: id, label: s.label, hint: found.stacks.get(id) })),
          initialValues: [...stacks],
          required: false,
        }),
      ),
    );
    if (stacks.size) {
      servers = new Set(
        bail(
          await p.multiselect({
            message: "Which of these run a server? (adds the server sections of their rules)",
            options: [...stacks].map((id) => ({ value: id, label: STACKS[id].label, hint: found.servers.get(id) })),
            initialValues: [...servers].filter((id) => stacks.has(id)),
            required: false,
          }),
        ),
      );
    }
  }
  servers = new Set([...servers].filter((id) => stacks.has(id)));

  // 3. Team or personal
  let sharing = opts.sharing ?? state.sharing ?? "team";
  if (ask && !opts.sharing) {
    sharing = bail(
      await p.select({
        message: "Who is this install for?",
        initialValue: sharing,
        options: [
          { value: "team", label: "Team", hint: "committed with the repo, everyone gets it" },
          { value: "personal", label: "Personal", hint: "git-ignored, just for you" },
        ],
      }),
    );
  }

  // 4. Plan
  const planned = classify(root, planFiles({ stacks, servers }), state);
  const count = (status) => planned.filter((f) => f.status === status).length;
  const modified = planned.filter((f) => f.status === "modified");

  p.note(
    [
      `${pc.bold(listSkills().length)} skills  ${pc.dim("→ .claude/skills/")}`,
      `${pc.bold(stacks.size)} rule files  ${pc.dim("→ .claude/rules/")}  ${pc.dim([...stacks].map((s) => STACKS[s].label).join(", "))}`,
      ...(planned.some((f) => f.kind === "config")
        ? [`${pc.bold(planned.filter((f) => f.kind === "config").length)} tool configs  ${pc.dim("→ .skillz/")}`]
        : []),
      `${pc.bold(4)} hooks  ${pc.dim(`lint, doctor, check, stop → .claude/hooks/, ${sharing === "personal" ? "settings.local.json" : "settings.json"}`)}`,
      `${pc.bold(1)} git hook  ${pc.dim("pre-commit → .githooks/, core.hooksPath")}`,
      "",
      `${pc.green(`${count("new")} new`)}  ${pc.cyan(`${count("update")} updated`)}  ${pc.dim(`${count("unchanged")} unchanged`)}  ${modified.length ? pc.yellow(`${modified.length} changed locally`) : ""}`,
    ].join("\n"),
    opts.dryRun ? "Plan (dry run)" : "Plan",
  );

  let overwrite = new Set();
  if (modified.length) {
    if (ask) {
      overwrite = new Set(
        bail(
          await p.multiselect({
            message: "These files were changed after skillz wrote them. Overwrite which?",
            options: modified.map((f) => ({ value: f.target, label: f.target })),
            initialValues: [],
            required: false,
          }),
        ),
      );
    } else {
      p.log.warn(`Keeping ${modified.length} locally changed file${modified.length > 1 ? "s" : ""}:\n${modified.map((f) => "  " + f.target).join("\n")}`);
    }
  }

  if (opts.dryRun) {
    const lines = planned.filter((f) => f.status !== "unchanged").map((f) => `${f.status.padEnd(9)} ${f.target}`);
    p.log.message(lines.join("\n") || "Nothing to change.");
    p.outro("Dry run, nothing written.");
    return;
  }

  // 5. Install
  const toWrite = planned.filter((f) => f.status === "new" || f.status === "update" || overwrite.has(f.target));
  const kept = planned.filter((f) => f.status !== "modified" || overwrite.has(f.target));

  await step(opts, "Installing skills", async () => {
    writeFiles(root, toWrite.filter((f) => f.kind === "skill"));
    return `Skills ready ${pc.dim(listSkills().join(", "))}`;
  });

  if (stacks.size) {
    await step(opts, "Installing language rules", async () => {
      writeFiles(root, toWrite.filter((f) => f.kind === "rule"));
      return `Rules ready ${pc.dim([...stacks].map((s) => STACKS[s].rule).join(", "))}`;
    });
  }

  const configs = toWrite.filter((f) => f.kind === "config");
  if (configs.length) {
    await step(opts, "Copying tool configs", async () => {
      writeFiles(root, configs);
      return `Configs ready in .skillz/ ${pc.dim("wire them in with /setup-validation")}`;
    });
  }

  let hookResult;
  await step(opts, "Wiring the hooks", async () => {
    writeFiles(root, toWrite.filter((f) => f.kind === "hook"));
    hookResult = installHooks(root, hookSettings(), { sharing });
    if (hookResult.error) return pc.yellow(`Lint hook copied, settings left alone: ${hookResult.error}`);
    return hookResult.added ? `Hooks added to ${path.relative(root, hookResult.file)}` : "Hooks already wired";
  });
  let githooks;
  await step(opts, "Installing the pre-commit hook", async () => {
    writeFiles(root, toWrite.filter((f) => f.kind === "githook"));
    githooks = setHooksPath(root, { sharing });
    return githooks.done.length ? `Pre-commit hook ready ${pc.dim(githooks.done.join(", "))}` : pc.yellow("Pre-commit hook copied, not switched on");
  });
  if (githooks.left.length) p.log.warn(`Pre-commit hook:\n${githooks.left.map((l) => "  " + l).join("\n")}`);


  if (sharing === "personal") {
    await step(opts, "Keeping it out of git", async () => {
      const added = ignorePaths(root, planned);
      return added ? `Added ${added} entries to .gitignore` : ".gitignore already covers it";
    });
  }

  let wired = null;
  if (opts.wire && configs.length) {
    await step(opts, "Wiring .skillz/ into the project's configs", async () => {
      wired = wireStacks(root, stacks);
      return `Wired: ${wired.done.length ? wired.done.join(", ") : "nothing to change"}`;
    });
    if (wired.left.length) p.log.warn(`Left for /setup-validation:\n${wired.left.map((l) => "  " + l).join("\n")}`);
  }

  saveState(root, {
    files: kept,
    stacks,
    servers,
    sharing,
    version: pkg.version,
    pending: configs.length ? ["setup-validation"] : [],
  });

  // 6. Goals and proof
  const isEmpty = (file) => !existsSync(file) || !readFileSync(file, "utf8").trim();
  const needsGoals = isEmpty(path.join(root, ".claude", "skills", "project-goals", "GOALS.md"));
  const needsProof = isEmpty(path.join(root, ".claude", "skills", "prove-it", "PROOF.md"));

  // Run inside a Claude session (`! npx jaka-k/skillz`): the output lands in the conversation, so brief the agent.
  if (process.env.CLAUDECODE) {
    p.outro(pc.green("Factory installed."));
    console.log("\n" + agentBrief({ needsGoals, needsProof, newConfigs: configs.length > 0, wired }));
    return;
  }

  const canStart = ask && opts.claude && needsGoals && onPath("claude");
  const todo = [
    needsGoals && `Set the project goals: run ${pc.cyan('claude "/project-goals"')}`,
    needsProof && `Write how to prove changes work: ${pc.cyan("/prove-it")}`,
    configs.length && `Wire the tool configs: ${pc.cyan("/setup-validation")}`,
  ].filter(Boolean);

  p.note(
    todo.length
      ? [...todo, `Then start work with ${pc.cyan("/orchestrator")}.`].join("\n")
      : `Start work with ${pc.cyan("/orchestrator")}, ${pc.cyan("/ddd-orchestrator")} or ${pc.cyan("/debug-orchestrator")}.`,
    "Next",
  );

  if (canStart) {
    const start = bail(await p.confirm({ message: "Start Claude now to set the project goals?", initialValue: true }));
    p.outro(pc.green("Factory installed."));
    if (start) spawnSync("claude", ["/project-goals"], { cwd: root, stdio: "inherit" });
    return;
  }
  p.outro(pc.green("Factory installed."));
}

main().catch((err) => {
  p.cancel(err.message);
  process.exit(1);
});
