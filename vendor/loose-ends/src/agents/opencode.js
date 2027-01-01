import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { removeFile, writeSafely } from "../files.js";
import { ask, read, write } from "./plugin.js";

const dir = () => join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode");
const file = (name) => join(dir(), "plugins", `${name}.js`);

const source = ({ bin, name }) => `// Written by ${name}. Remove it with: ${name} uninstall opencode
${ask(bin, "opencode")}
export default {
  id: ${JSON.stringify(name)},
  async setup(ctx) {
    const cwd = ctx.location.directory;
    const children = new Map();
    // A subagent's session has a parent. The list belongs to the session the user talks to.
    const isChild = async (sessionID) => {
      if (!children.has(sessionID)) {
        const session = await ctx.session.get({ sessionID }).catch(() => null);
        children.set(sessionID, Boolean((session?.data ?? session)?.parentID));
      }
      return children.get(sessionID);
    };
    const tell = (sessionID, text) => ctx.session.synthetic({ sessionID, text, description: ${JSON.stringify(name)}, delivery: "steer" });

    await ctx.session.hook("prompt", async (event) => {
      if (await isChild(event.sessionID)) return;
      const { text } = await ask({ kind: "prompt", session: event.sessionID, cwd, text: event.prompt.text });
      if (text) event.prompt.text += "\\n\\n" + text;
    });
    await ctx.tool.hook("execute.after", async (event) => {
      if (await isChild(event.sessionID)) return;
      const { text } = await ask({ kind: "tool", session: event.sessionID, cwd });
      if (text) await tell(event.sessionID, text);
    });
    await ctx.session.hook("experimental.idle", async (event) => {
      if (await isChild(event.sessionID)) return;
      const { keepGoing } = await ask({ kind: "stop", session: event.sessionID, cwd });
      if (keepGoing) await tell(event.sessionID, keepGoing);
    });
  },
};
`;

export const opencode = {
  id: "opencode",
  name: "OpenCode",
  bin: "opencode",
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
