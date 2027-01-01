// Cleans up a rough prompt outside an agent, for pasting anywhere. It asks a
// coding agent that is already installed and signed in, so it needs no API key.

import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { UserError, findAgent } from "../vendor/loose-ends/src/index.js";

export const INSTRUCTIONS = `Rewrite the rough prompt below so that a coding agent can act on it. It was typed in a hurry or dictated, so expect typos, misheard words and several requests run together.

Rules:
- Keep every request. Add none. A question stays a question.
- Where the writer corrects themselves, keep only what they settled on.
- Repair misheard or misspelled technical words when the meaning is clear. Keep names, numbers, paths and quoted text exactly as written.
- Start with one sentence that says what the result should be. Then one bullet per request. Then any limits the writer set.
- If something needed is missing, end with "Find out first:" and one bullet per gap. Do not fill a gap by guessing.
- Use the writer's language. Plain words, no headings, no introduction, no comment about your changes.

Reply with the rewritten prompt and nothing else.

Rough prompt:
`;

/** How to ask each agent one question without letting it act. */
const ASK = {
  claude: (prompt) => ({ args: ["-p", "--tools", ""], input: prompt }),
  codex: (prompt) => ({ args: ["exec", "--skip-git-repo-check", "-s", "read-only", "-"], input: prompt }),
  gemini: (prompt) => ({ args: ["--approval-mode", "plan", "-p", prompt] }),
  copilot: (prompt) => ({ args: ["-s", "-p", prompt] }),
  cursor: (prompt) => ({ args: ["-p", "--mode", "ask", "--trust", prompt] }),
  pi: (prompt) => ({ args: ["--no-tools", "-p", prompt] }),
};

export const polishers = Object.keys(ASK);

export function polish(text, only) {
  if (only && !ASK[only]) throw new UserError(`--with takes one of: ${polishers.join(", ")}.`);
  const problems = [];
  for (const id of only ? [only] : polishers) {
    const { bin, name } = findAgent(id);
    const { args, input = "" } = ASK[id](INSTRUCTIONS + text);
    // An empty folder, so no project's instructions get mixed in. The hooks stay quiet.
    const r = spawnSync(bin, args, { input, cwd: tmpdir(), encoding: "utf8", timeout: 120_000, env: { ...process.env, WASTEBOOK_OFF: "1", LOOSE_ENDS_OFF: "1" } });
    if (r.error?.code === "ENOENT") continue;
    if (r.status === 0 && r.stdout.trim()) return { by: name, text: r.stdout.trim() };
    problems.push(`${name}: ${(r.error?.message ?? (r.stderr.trim() || r.stdout.trim()).split("\n").at(-1)) || "no answer"}`);
  }
  throw new UserError(problems.length ? `No agent could answer.\n  ${problems.join("\n  ")}` : `This needs one of these, installed and signed in: ${polishers.join(", ")}.`);
}
