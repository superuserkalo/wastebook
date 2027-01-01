// Copilot CLI takes no extra text when a message is sent, so it hears about the
// message after its first tool call, or when it wants to stop.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { removeFile, writeSafely } from "../files.js";

const EVENTS = { userPromptSubmitted: "prompt", postToolUse: "tool", agentStop: "stop" };
const dir = () => process.env.COPILOT_HOME || join(homedir(), ".copilot");
const file = (name) => join(dir(), "hooks", `${name}.json`);

export const copilot = {
  id: "copilot",
  name: "Copilot CLI",
  bin: "copilot",
  dir,
  install({ command, name }) {
    // Copilot's payload does not name its event, so the command does.
    const hooks = Object.fromEntries(
      Object.keys(EVENTS).map((event) => [event, [{ type: "command", bash: `${command("copilot")} ${event}`, timeoutSec: 10 }]]),
    );
    writeSafely(file(name), JSON.stringify({ version: 1, hooks }, null, 2) + "\n");
    return [file(name)];
  },
  uninstall: ({ name }) => (removeFile(file(name)) ? [file(name)] : []),
  installed: ({ name }) => existsSync(file(name)),
  read(event, p) {
    const kind = EVENTS[event];
    return kind ? { kind, session: p.sessionId, cwd: p.cwd, text: p.prompt, canHear: false } : null;
  },
  write(event, kind, { text, keepGoing }) {
    if (kind === "stop") return keepGoing ? { decision: "block", reason: keepGoing } : null;
    return text ? { additionalContext: text } : null;
  },
};
