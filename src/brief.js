// What the agent should do next, when skillz runs inside a Claude session.
// The output lands in the conversation, so it is written to the agent.
export function agentBrief({ needsGoals, needsProof, newConfigs, wired = null }) {
  const todo = [
    needsGoals && "- GOALS.md is empty: run project-goals with the user now.",
    needsProof && "- PROOF.md is empty: run prove-it's setup with the user now.",
    newConfigs && !wired && "- Tool configs are in .skillz/: follow .claude/skills/setup-validation/SKILL.md.",
    wired && `- Wired in by the installer: ${wired.done.join("; ") || "nothing"}.`,
    wired && `- Still for you (setup-validation): ${wired.left.join("; ")}.`,
  ].filter(Boolean);

  if (!todo.length) return "For the agent:\nEverything is set up. Start work with the orchestrator.";

  const order = needsGoals ? "Ask the questions one at a time. Start with the goals." : "Ask the questions one at a time.";
  return ["For the agent:", ...todo, order, "`node .claude/hooks/doctor.mjs` lists what is still open; it also runs at every session start."].join("\n");
}
