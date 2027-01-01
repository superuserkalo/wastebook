// The agents this tool can hook into. Each one says how to install the hooks,
// how to read what the agent sends, and how to word the answer.
//
// `read(event, payload)` returns one of these, or null to ignore the event:
//   { kind: "prompt", session, cwd, text, mid?, canHear? }
//   { kind: "step",   session, cwd, text }   before a model call; `text` is the latest message
//   { kind: "tool",   session, cwd }
//   { kind: "stop",   session, cwd }
// `write(event, kind, result)` returns the object to print as JSON.

import { antigravity } from "./antigravity.js";
import { claude, codex, devin, droid, gemini } from "./claude-style.js";
import { copilot } from "./copilot.js";
import { cursor } from "./cursor.js";
import { opencode } from "./opencode.js";
import { pi } from "./pi.js";

export const agents = [claude, codex, cursor, copilot, opencode, gemini, antigravity, pi, droid, devin];

export const findAgent = (id) => agents.find((a) => a.id === id);
