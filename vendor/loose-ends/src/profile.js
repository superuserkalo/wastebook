// The words this tool says. Another tool can build on the same engine with its
// own profile: see "Building on it" in docs/design.md.

import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const quote = (text, max = 300) => {
  const line = text.replace(/\s+/g, " ").trim();
  return `"${line.length > max ? line.slice(0, max - 1) + "…" : line}"`;
};
const list = (ends) => ends.map((e) => `  ${e.id}  ${e.text}`).join("\n");

const commands = (id) => `  loose-ends add ${id} "first request" "second request"  (every separate request, in the user's words)
  loose-ends none ${id}  (it only needs a reply)
  loose-ends done ${id}.1 "what shows it works"
  loose-ends skip ${id}.1 "why"
  loose-ends wait ${id}.1 "the question"  (only the user can unblock it)`;

export const profile = {
  name: "loose-ends",
  version,
  folder: ".loose-ends",
  /** Commands an agent may run without asking. They only write to the record. */
  agentCommands: ["add", "none", "done", "skip", "wait", "list", "show"],

  say: {
    arrived({ messages, earlier }) {
      const parts = messages.map((m) => {
        if (m.from === "note") return `[loose-ends] The user left this note while you were working (${m.id}): ${quote(m.text, 2000)}`;
        const during = m.mid ? " It arrived while you were working, so finish what you had started as well." : "";
        return `[loose-ends] The user's message is saved as ${m.id}.${during}`;
      });
      parts.push(`Before you act on it, list what it asks for. Close each request as you finish it.\n${commands(messages.at(-1).id)}`);
      if (earlier.length) parts.push(`Still open from before:\n${list(earlier)}`);
      return parts.join("\n");
    },

    keepGoing({ open, unsorted, news }) {
      const parts = ["[loose-ends] Not finished yet."];
      if (news) parts.push(news);
      const waiting = unsorted.filter((m) => !news?.includes(m.id));
      if (waiting.length) {
        parts.push(`These messages were never listed. Run loose-ends add <id> "request" …, or loose-ends none <id>:\n${waiting.map((m) => `  ${m.id}  ${quote(m.text)}`).join("\n")}`);
      }
      if (open.length) {
        parts.push(`These requests are still open. Do them, then close each one with done, skip or wait:\n${list(open)}`);
      }
      return parts.join("\n");
    },

    leftOpen({ open, unsorted }) {
      const n = open.length + unsorted.length;
      return `loose-ends: ${n} ${n === 1 ? "request is" : "requests are"} still open. Run "loose-ends" to see ${n === 1 ? "it" : "them"}.`;
    },

    rules() {
      return `## Loose ends

Users send several requests at once, and more while you work. Use the \`loose-ends\` command so none is lost.

- When a message asks for more than one thing, list each request before you start: \`loose-ends add "first request" "second request"\`. It prints an id for each one.
- When a request is finished, run \`loose-ends done <id> "what shows it works"\`.
- If you will not do one, run \`loose-ends skip <id> "why"\`. If only the user can unblock it, run \`loose-ends wait <id> "the question"\`.
- Before you say you are finished, run \`loose-ends list\`. It also shows notes the user left while you were working. Nothing may be open.`;
    },
  },

  commands: {},
};
