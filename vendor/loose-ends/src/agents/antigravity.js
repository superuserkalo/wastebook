// Antigravity has no event for a sent message. It has one before every model
// call, which carries the latest message.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { editJson, readJson } from "../files.js";

const EVENTS = { PreInvocation: "step", Stop: "stop" };
const file = () => join(homedir(), ".gemini", "config", "hooks.json");

export const antigravity = {
  id: "antigravity",
  name: "Antigravity CLI",
  bin: "agy",
  dir: () => join(homedir(), ".gemini", "antigravity-cli"),
  install({ command, name }) {
    editJson(file(), name, (data) => {
      const hook = { type: "command", command: command("antigravity"), timeout: 10 };
      data[name] = { PreInvocation: [hook], Stop: [hook] };
    });
    return [file()];
  },
  uninstall({ name }) {
    return existsSync(file()) && editJson(file(), name, (data) => delete data[name], { backup: false }) ? [file()] : [];
  },
  installed: ({ name }) => Boolean(readJson(file()).data[name]),
  read(event, p) {
    const kind = EVENTS[p.hookEventName];
    const isSubagent = p.rootConversationId && p.rootConversationId !== p.conversationId;
    if (!kind || isSubagent) return null;
    return { kind, session: p.conversationId, cwd: p.cwd || p.workspacePaths?.[0], text: p.lastUserInput };
  },
  write(event, kind, { text, keepGoing }) {
    if (kind === "stop") return keepGoing ? { decision: "continue", reason: keepGoing } : {};
    return text ? { injectSteps: [{ systemMessage: { systemMessage: text } }] } : {};
  },
};
