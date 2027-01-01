// What the agent should do next, when skillz runs inside a Claude session.
// The output lands in the conversation, so it is written to the agent.
export function agentBrief({ needsGoals, needsProof, newConfigs }) {
  const todo = [
    needsGoals && "- GOALS.md is empty: run project-goals with the user now.",
    needsProof && "- PROOF.md is empty: run prove-it's setup with the user now.",
    newConfigs && "- Tool configs are in .skillz/: follow .claude/skills/setup-validation/SKILL.md.",
  ].filter(Boolean);

  if (!todo.length) return "For the agent:\nEverything is set up. Start work with the orchestrator.";

  const order = needsGoals ? "Ask the questions one at a time. Start with the goals." : "Ask the questions one at a time.";
  return ["For the agent:", ...todo, order].join("\n");
}
