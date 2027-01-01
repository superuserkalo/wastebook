import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { removeFile, writeSafely } from "../files.js";
import { ask, read, write } from "./plugin.js";

const dir = () => process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
const file = (name) => join(dir(), "extensions", `${name}.js`);

const source = ({ bin, name }) => `// Written by ${name}. Remove it with: ${name} uninstall pi
${ask(bin, "pi")}
export default function (pi) {
  const type = ${JSON.stringify(name)};
  const say = (content) => ({ customType: type, content, display: false });
  const id = (ctx) => ({ session: ctx.sessionManager.getSessionId(), cwd: ctx.cwd });
  let unsaid = "";

  pi.on("input", async (event, ctx) => {
    if (event.source === "extension") return;
    const mid = Boolean(event.streamingBehavior);
    const { text } = await ask({ kind: "prompt", ...id(ctx), text: event.text, mid });
    if (!text) return;
    if (mid) pi.sendMessage(say(text), { deliverAs: event.streamingBehavior });
    else unsaid = text;
  });
  pi.on("before_agent_start", async () => {
    if (!unsaid) return;
    const message = say(unsaid);
    unsaid = "";
    return { message };
  });
  pi.on("tool_result", async (event, ctx) => {
    const { text } = await ask({ kind: "tool", ...id(ctx) });
    if (text) return { content: [...event.content, { type: "text", text }] };
  });
  pi.on("agent_end", async (event, ctx) => {
    // After an error or Escape, the agent should stay stopped.
    const last = event.messages.at(-1);
    if (last?.stopReason === "aborted" || last?.stopReason === "error") return;
    const { keepGoing } = await ask({ kind: "stop", ...id(ctx) });
    if (keepGoing) pi.sendMessage(say(keepGoing), { triggerTurn: true, deliverAs: "followUp" });
  });
}
`;

export const pi = {
  id: "pi",
  name: "Pi",
  bin: "pi",
  dir,
  install(tool) {
    writeSafely(file(tool.name), source(tool));
    return [file(tool.name)];
  },
  uninstall: ({ name }) => (removeFile(file(name)) ? [file(name)] : []),
  installed: ({ name }) => existsSync(file(name)),
  read,
  write,
};
