// Cursor takes no extra text when a message is sent, so it hears about the
// message after its first tool call, or when it wants to stop.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { editJson, readJson } from "../files.js";

const EVENTS = { beforeSubmitPrompt: "prompt", postToolUse: "tool", stop: "stop" };
const file = () => join(homedir(), ".cursor", "hooks.json");
const isOurs = (tool) => (h) => typeof h?.command === "string" && h.command.includes(`${tool}' hook cursor`);

function remove(data, tool) {
  for (const [event, list] of Object.entries(data.hooks ?? {})) {
    if (!Array.isArray(list)) continue;
    const kept = list.filter((h) => !isOurs(tool)(h));
    if (kept.length) data.hooks[event] = kept;
    else delete data.hooks[event];
  }
}

export const cursor = {
  id: "cursor",
  name: "Cursor",
  bin: "cursor-agent",
  dir: () => join(homedir(), ".cursor"),
  install({ command, name }) {
    editJson(file(), name, (data) => {
      data.version ??= 1;
      data.hooks ??= {};
      remove(data, name);
      for (const event of Object.keys(EVENTS)) {
        (data.hooks[event] ??= []).push({ command: command("cursor"), timeout: 10, ...(event === "stop" && { loop_limit: 10 }) });
      }
    });
    return [file()];
  },
  uninstall({ name }) {
    return existsSync(file()) && editJson(file(), name, (data) => remove(data, name), { backup: false }) ? [file()] : [];
  },
  installed: ({ name }) => (readJson(file()).data.hooks?.stop ?? []).some(isOurs(name)),
  read(event, p) {
    const kind = EVENTS[p.hook_event_name];
    // After an error or when the user presses stop, the agent should stay stopped.
    if (!kind || (kind === "stop" && p.status && p.status !== "completed")) return null;
    return { kind, session: p.conversation_id, cwd: p.workspace_roots?.[0] ?? p.cwd, text: p.prompt, canHear: false };
  },
  write(event, kind, { text, keepGoing }) {
    if (kind === "prompt") return { continue: true };
    if (kind === "tool") return text ? { additional_context: text } : {};
    return keepGoing ? { followup_message: keepGoing } : {};
  },
};
