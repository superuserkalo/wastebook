// The command line. The user and the agent use the same commands.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findAgent } from "./agents/index.js";
import { Engine } from "./engine.js";
import { writeBlock } from "./files.js";
import { install, onPath, paths, status, uninstall } from "./install.js";
import { UserError } from "./store.js";

const print = (text = "") => {
  process.stdout.write(text + "\n");
};
const colour = process.stdout.isTTY && !process.env.NO_COLOR;
const bold = (t) => (colour ? `\x1b[1m${t}\x1b[22m` : t);
const dim = (t) => (colour ? `\x1b[2m${t}\x1b[22m` : t);
const oneLine = (text, max = 72) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? line.slice(0, max - 1) + "…" : line;
};

export async function main(profile, argv) {
  // "loose-ends --all" is short for "loose-ends list --all".
  const [name = "list", ...args] = /^--(all|json|md)$/.test(argv[0] ?? "") ? ["list", ...argv] : argv;
  try {
    const command = profile.commands[name] ?? commands[name];
    if (["--version", "-v"].includes(name)) return print(profile.version), 0;
    if (["--help", "-h", "help"].includes(name)) return print(profile.help ?? help(profile)), 0;
    if (!command) throw new UserError(`Unknown command "${name}". Run "${profile.name} help".`);
    const code = await command({ profile, args, engine: new Engine(profile, process.cwd()), print, bold, dim });
    return typeof code === "number" ? code : 0;
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    process.stderr.write(`${profile.name}: ${error.message}\n`);
    return 1;
  }
}

const help = (p) => `${p.name} ${p.version}
Keeps track of every request you send a coding agent.

For you
  ${p.name}                      what is still open in this project
  ${p.name} note "…"             leave a thought for the agent while it works
  ${p.name} list --all           include finished requests (--json for scripts)
  ${p.name} show <id>            the full message a request came from
  ${p.name} clear                forget everything recorded in this project

Setup
  ${p.name} install [agent …]    add hooks to the agents on this computer
  ${p.name} uninstall [agent …]  remove them
  ${p.name} status               which agents are connected
  ${p.name} rules [file]         instructions for an agent without hooks

For the agent
  ${p.name} add <message> "…"    list the requests in a message
  ${p.name} none <message>       it only needs a reply
  ${p.name} done <id> "…"        finished, and what shows it
  ${p.name} skip <id> "why"      will not be done
  ${p.name} wait <id> "…"        only the user can unblock it`;

function need(args, count, usage) {
  if (args.length < count || args.slice(0, count).some((a) => !a.trim())) throw new UserError(`Usage: ${usage}`);
}

const isId = (text) => /^[a-z][a-z0-9]{2}$/.test(text);

export const commands = {
  list({ profile, args, engine, print, bold, dim }) {
    const state = engine.state();
    const all = args.includes("--all");
    const messages = [...state.messages.values()];
    if (args.includes("--json")) {
      print(JSON.stringify(messages.map((m) => ({ id: m.id, from: m.from, agent: m.agent, at: m.at, text: m.text, sorted: m.sorted || !m.sort, requests: state.endsOf(m.id).map(({ id, text, state, note, proof }) => ({ id, text, state, note, proof })) })), null, 2));
      return;
    }
    const marks = { open: "open", waiting: "waiting", done: "done", skipped: "skipped" };
    let shown = 0;
    for (const m of messages) {
      const ends = state.endsOf(m.id).filter((e) => all || e.state === "open" || e.state === "waiting");
      const unsorted = m.sort && !m.sorted;
      if (!ends.length && !unsorted) continue;
      if (shown++) print();
      print(bold(`"${oneLine(m.text)}"`));
      if (unsorted) print(`  ${m.id.padEnd(7)}${m.from === "note" && !m.session ? "waiting for an agent to pick it up" : "not listed yet"}`);
      for (const e of ends) {
        print(`  ${e.id.padEnd(7)}${marks[e.state].padEnd(9)}${e.text}`);
        if (e.note) print(dim(`  ${" ".repeat(16)}${e.note}`));
      }
    }
    if (!shown) print(messages.length ? "Nothing is open." : `Nothing recorded in this project yet.`);
  },

  show({ args, engine, print, profile }) {
    need(args, 1, `${profile.name} show <id>`);
    const message = engine.state().messages.get(args[0].split(".")[0]);
    if (!message) throw new UserError(`There is no message "${args[0]}".`);
    print(message.text);
  },

  note({ args, engine, print, profile }) {
    const text = args.length ? args.join(" ") : process.stdin.isTTY ? "" : readFileSync(0, "utf8").trim();
    need([text], 1, `${profile.name} note "your thought"`);
    const { id, working } = engine.note(text);
    print(working ? `Saved as ${id}. The agent gets it after its next step.` : `Saved as ${id}. The next agent you message in this project gets it.`);
  },

  clear({ engine, print }) {
    const state = engine.state();
    const open = state.open().length;
    engine.store.locked(() => engine.store.erase());
    print(`Cleared ${state.messages.size} messages${open ? `, with ${open} requests still open` : ""}.`);
  },

  add({ args, engine, print, profile }) {
    const usage = `${profile.name} add <message> "first request" "second request"`;
    need(args, 1, usage);
    const known = isId(args[0]);
    if (known) need(args, 2, usage);
    const ends = known ? engine.add(args[0], args.slice(1)) : engine.addLoose(args);
    for (const e of ends) print(`${e.id}  ${e.text}`);
    if (!known) return;
    const message = engine.state().messages.get(args[0]);
    print(`\nCheck this against the message, and add anything you missed:\n"${message.text.trim()}"`);
  },

  none({ args, engine, print, profile }) {
    need(args, 1, `${profile.name} none <message>`);
    engine.none(args[0]);
    print(`${args[0]}: nothing to do.`);
  },

  done: closer("done", `"what shows it works"`),
  skip: closer("skipped", `"why"`),
  wait: closer("waiting", `"the question"`),

  install({ args, print, profile }) {
    const { bin, results, onPath: found } = install(profile, args);
    for (const { agent, error } of results) print(`${agent.name.padEnd(18)}${error ? `not connected: ${error.message}` : "connected"}`);
    if (!results.length) print("No supported agent was found on this computer.");
    const next = results.filter((r) => !r.error && r.agent.next).map((r) => r.agent.next);
    if (!found) next.push(`Add ${join(bin, "..")} to your PATH, so you can run ${profile.name} yourself.`);
    for (const other of profile.contains ?? []) {
      if (results.some(({ agent }) => agent.installed({ name: other }))) next.push(`Run "${other} uninstall". ${profile.name} already contains it, and with both you would be asked everything twice.`);
    }
    if (results.length) next.push("Restart agents that are already open.");
    if (next.length) print(`\nNext\n${next.map((n) => `  ${n}`).join("\n")}`);
    print(`\nFor any other agent: ${profile.name} rules AGENTS.md`);
    return results.some((r) => r.error) ? 1 : 0;
  },

  uninstall({ args, print, profile }) {
    const { results, everything } = uninstall(profile, args);
    for (const { agent, files, error } of results) {
      if (error) print(`${agent.name}: ${error.message}`);
      else if (files.length) print(`${agent.name} disconnected.`);
    }
    if (everything) print(`${profile.name} is removed. Records stay in each project's ${profile.folder} folder.`);
    return results.some((r) => r.error) ? 1 : 0;
  },

  status({ print, profile }) {
    for (const { agent, present, installed, error } of status(profile)) {
      print(`${agent.name.padEnd(18)}${error ? error.message : installed ? "connected" : present ? "not connected" : "not on this computer"}`);
    }
  },

  rules({ args, print, profile }) {
    if (!args[0]) return print(profile.say.rules());
    writeBlock(args[0], profile.name, profile.say.rules());
    print(`Added the instructions to ${args[0]}.`);
  },

  /** Agents call this. Whatever goes wrong here must not hold up the agent. */
  async hook({ args: [id, event], profile }) {
    const off = `${profile.name.toUpperCase().replaceAll("-", "_")}_OFF`;
    if (process.env[off]) return;
    try {
      const agent = findAgent(id);
      const input = agent.read(event, JSON.parse(readFileSync(0, "utf8")));
      if (!input?.session) return;
      const result = handle(new Engine(profile, input.cwd || process.cwd()), { agent: id, ...input });
      for (const key of Object.keys(result)) result[key] = withFullPath(profile, result[key]);
      const answer = agent.write(event, input.kind === "step" ? "prompt" : input.kind, result);
      if (answer) print(JSON.stringify(answer));
    } catch (error) {
      try {
        const { runtime } = paths(profile);
        mkdirSync(runtime, { recursive: true });
        appendFileSync(join(runtime, "errors.log"), `${new Date().toISOString()} ${id} ${event ?? ""} ${error.stack}\n`);
      } catch {
        // Nowhere to write the error either.
      }
    }
  },
};

function closer(state, what) {
  return ({ args, engine, print, profile }) => {
    const verb = { done: "done", skipped: "skip", waiting: "wait" }[state];
    need(args, 2, `${profile.name} ${verb} <id> ${what}`);
    const note = args.slice(1).join(" ").trim();
    const end = engine.close(args[0], state, note);
    print(`${end.id} ${state}: ${end.text}`);
  };
}

export function handle(engine, input) {
  const { kind, session, text } = input;
  if (kind === "stop") return engine.stop({ session });
  if (kind === "tool") return { text: engine.tool({ session }) };
  if (kind === "step") {
    // The same message shows up before every model call, so only a new one counts.
    const last = [...engine.state().messages.values()].filter((m) => m.session === session && m.from === "chat").at(-1);
    if (last?.text === text) return { text: engine.tool({ session }) };
  }
  return { text: engine.prompt(input) ?? null };
}

/** If the command is not on the agent's PATH, tell the agent where it is. */
function withFullPath(profile, text) {
  if (!text || onPath(profile.name)) return text;
  const { bin } = paths(profile);
  if (!existsSync(bin)) return text;
  return text.replace(new RegExp(`\\b${profile.name} (?=(${[...profile.agentCommands, ...Object.keys(profile.commands)].join("|")})\\b)`, "g"), `${bin} `);
}
