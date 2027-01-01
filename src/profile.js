import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { UserError } from "../vendor/loose-ends/src/index.js";
import { readArgs } from "./args.js";
import { evidence, gather, lookUp, quote, recheck, runCommand } from "./evidence.js";
import { polish } from "./polish.js";
import { entries, grade, markdown, summary, text as ledger } from "./report.js";

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

const short = (text, max = 300) => {
  const line = text.replace(/\s+/g, " ").trim();
  return `"${line.length > max ? line.slice(0, max - 1) + "…" : line}"`;
};
const list = (ends) => ends.map((e) => `  ${e.id}  ${e.text}`).join("\n");

const howToWrite = (id) => `  wastebook write ${id} --goal "the result they want" --ask "one request" --ask "another" \\
    --found "src/theme.ts:14 | what it tells you" --assume "what you decided yourself"
  One --ask for every separate request, none dropped and none added. Where they correct themselves, use what they settled on.
  Fill gaps from the project before you assume. Each --found is checked, so open the file first.
  If it only needs a reply: wastebook none ${id}`;

const howToFinish = (id) => `  wastebook run -- <command>      runs a test or build and keeps the result as evidence, such as r-k3f
  wastebook done ${id}.1 --run r-k3f      or  --file src/theme.ts:14  or  --file src/theme.ts --has "exact text"
  wastebook done ${id}.1 --stated "why it cannot be checked"      only if there is no way to check
  wastebook skip ${id}.1 "why"      wastebook wait ${id}.1 "the question only they can answer"`;

const rules = () => `## Wastebook

Users type fast and dictate. Turn each message into a clean brief before you work, and prove each request before you call it finished.

- Before you start: \`wastebook write --goal "the result" --ask "one request" --ask "another" --found "src/theme.ts:14 | what it tells you" --assume "what you decided"\`. One \`--ask\` for every separate request. It prints an id for each one.
- Run tests and builds with \`wastebook run -- <command>\`. It keeps the result as evidence and prints an id.
- When a request is finished: \`wastebook done <id> --run <run id>\`, or \`--file <path>:<line>\`. Use \`--stated "why"\` only if it cannot be checked.
- If you will not do one: \`wastebook skip <id> "why"\`. If only the user can unblock it: \`wastebook wait <id> "the question"\`.
- Before you tell the user a fact about an outside service, check it: \`wastebook quote <address> "exact words"\`.
- Before you say you are finished, run \`wastebook check\`. It must find nothing.`;

/** Evidence of finished requests, for one session or for all of them. */
function proofs(state, session) {
  return [...state.ends.values()]
    .filter((e) => e.state === "done" && (session === undefined || state.messages.get(e.msg)?.session === session))
    .flatMap((e) => e.proof ?? []);
}

function need(ok, usage) {
  if (!ok) throw new UserError(`Usage: ${usage}`);
}

const commands = {
  list({ engine, args, print, bold, dim }) {
    const state = engine.state();
    if (args.includes("--json")) {
      const data = entries(state).map(({ message, copy, ends }) => ({
        id: message.id,
        text: message.text,
        goal: copy?.goal,
        assumed: copy?.assumed ?? [],
        found: copy?.found ?? [],
        requests: ends.map((e) => ({ id: e.id, text: e.text, state: grade(e), note: e.note, proof: e.proof ?? [] })),
      }));
      return print(JSON.stringify(data, null, 2));
    }
    if (args.includes("--md")) return print(markdown(state));
    const lines = ledger(state, { bold, dim });
    if (!lines.length) return print("Nothing recorded in this project yet.");
    for (const line of lines) print(line);
    print(summary([...state.ends.values()]));
  },

  write({ engine, args, print }) {
    const { rest, options } = readArgs(args, ["goal", "ask", "found", "assume"]);
    need(options.goal.length === 1 && options.ask.length, 'wastebook write <message> --goal "…" --ask "…" [--ask "…"] [--found "file:line | what it says"] [--assume "…"]');
    const found = options.found.map((f) => {
      const [pointer, ...says] = f.split("|");
      if (!says.join("").trim()) throw new UserError(`Write --found as "src/file.ts:12 | what it tells you".`);
      const { file, line } = lookUp(engine.store.root, pointer.trim());
      return { file, line, says: says.join("|").trim() };
    });
    const id = rest[0];
    const ends = id ? engine.add(id, options.ask) : engine.addLoose(options.ask);
    const msg = ends[0].msg;
    engine.store.append({ t: "copy", msg, goal: options.goal[0], found, assumed: options.assume });
    for (const e of ends) print(`${e.id}  ${e.text}`);
    if (id) print(`\nCheck this against the message. Add what you missed with: wastebook add ${id} "…"\n"${engine.state().messages.get(id).text.trim()}"`);
  },

  async run({ engine, args, print }) {
    const command = args[0] === "--" ? args.slice(1) : args;
    need(command.length, "wastebook run -- <command>");
    const { id, code } = await runCommand(engine, command);
    print(code === 0 ? `\n${id}: passed. Use it as evidence with --run ${id}` : `\n${id}: failed with exit code ${code}. A failed run is not evidence.`);
    return code;
  },

  async quote({ engine, args, print }) {
    need(args.length === 2, 'wastebook quote <address> "exact words"');
    const { id } = await quote(engine, args[0], args[1]);
    print(`${id}: the page says that. Use it as evidence with --quote ${id}`);
  },

  done({ engine, args, print }) {
    const { rest, options } = readArgs(args, ["run", "file", "has", "quote", "stated"]);
    need(rest.length === 1, "wastebook done <id> --run <run> | --file <path>:<line> | --stated \"why it cannot be checked\"");
    const state = engine.state();
    const end = state.ends.get(rest[0]);
    if (!end) throw new UserError(`There is no request "${rest[0]}". Run "wastebook list" to see them.`);
    const proof = gather(engine, state, options, state.messages.get(end.msg)?.at);
    if (!proof.length && !options.stated.length) {
      throw new UserError(`${end.id} needs evidence: --run <run>, or --file <path>:<line>. If it cannot be checked, say why with --stated "…".`);
    }
    engine.close(end.id, "done", options.stated[0], proof);
    print(`${end.id} ${proof.length ? "checked" : "stated, not checked"}: ${end.text}`);
  },

  fact({ engine, args, print }) {
    const { rest, options } = readArgs(args, ["run", "file", "has", "quote"]);
    need(rest.length === 1, 'wastebook fact "what is true" --file <path>:<line> | --run <run> | --quote <quote>');
    const proof = gather(engine, engine.state(), options);
    if (!proof.length) throw new UserError("A fact needs evidence: --file, --run or --quote.");
    engine.store.append({ t: "fact", text: rest[0], proof });
    print(`Recorded: ${rest[0]}`);
  },

  check({ engine, print }) {
    const state = engine.state();
    const problems = recheck(engine.store.root, state, proofs(state));
    const open = [...state.open(), ...state.unsorted()];
    for (const p of problems) print(p);
    for (const o of open) print(`${o.id} is still open: ${o.text.replace(/\s+/g, " ").slice(0, 100)}`);
    if (!problems.length && !open.length) print("Everything is closed, and the evidence still holds.");
    return problems.length || open.length ? 1 : 0;
  },

  polish({ args, print }) {
    const { rest, options } = readArgs(args, ["with"]);
    const text = rest.length ? rest.join(" ") : process.stdin.isTTY ? "" : readFileSync(0, "utf8");
    need(text.trim(), 'wastebook polish "rough prompt"   or   pbpaste | wastebook polish | pbcopy');
    print(polish(text.trim(), options.with[0]).text);
  },
};

const help = `wastebook ${version}
Turns rough prompts into a clean brief, and makes coding agents prove what they say they did.

For you
  wastebook                         the ledger of this project (--md for a pull request, --json for scripts)
  wastebook note "…"                leave a thought for the agent while it works
  wastebook polish "…"              clean up a prompt to paste anywhere (--with claude, codex, …)
  wastebook check                   is everything closed, and does the evidence still hold?
  wastebook show <id>               the message as you sent it
  wastebook clear                   forget everything recorded in this project

Setup
  wastebook install [agent …]       add hooks to the agents on this computer
  wastebook uninstall [agent …]     remove them
  wastebook status                  which agents are connected
  wastebook rules [file]            instructions for an agent without hooks

For the agent
  wastebook write <message> …       the clean copy: --goal, --ask, --found, --assume
  wastebook run -- <command>        run a command and keep the result as evidence
  wastebook quote <address> "…"     check that a page says exactly this
  wastebook done <id> …             finish a request: --run, --file, --quote or --stated
  wastebook fact "…" …              record a fact with its evidence
  wastebook skip | wait <id> "…"    will not be done, or only the user can unblock it`;

export const profile = {
  name: "wastebook",
  version,
  folder: ".wastebook",
  contains: ["loose-ends"],
  packageRoot,
  help,
  /**
   * Commands an agent may run without asking. `run` and `quote` are not here:
   * they start programs and reach the network, so the agent's own permission
   * rules must apply to them.
   */
  agentCommands: ["write", "add", "none", "done", "fact", "skip", "wait", "list", "show", "check"],
  commands,

  /** Finished requests whose evidence stopped being true keep the agent going. */
  holdFor: ({ state, session, store }) => recheck(store.root, state, proofs(state, session)),

  say: {
    rules,

    arrived({ messages, earlier }) {
      const parts = messages.map((m) => {
        if (m.from === "note") return `[wastebook] The user left this note while you were working (${m.id}): ${short(m.text, 2000)}`;
        const during = m.mid ? " It arrived while you were working, so finish what you had started as well." : "";
        return `[wastebook] The user's message is saved word for word as ${m.id}.${during} It may be dictated or typed in a hurry.`;
      });
      const id = messages.at(-1).id;
      parts.push(`Before you change anything, write the clean copy:\n${howToWrite(id)}`, `Then work, and prove each request when you finish it:\n${howToFinish(id)}`);
      if (earlier.length) parts.push(`Still open from before:\n${list(earlier)}`);
      return parts.join("\n");
    },

    keepGoing({ open, unsorted, extra, news }) {
      const parts = ["[wastebook] Not finished yet."];
      if (news) parts.push(news);
      const waiting = unsorted.filter((m) => !news?.includes(m.id));
      if (waiting.length) parts.push(`These messages were never written out:\n${waiting.map((m) => `  ${m.id}  ${short(m.text)}`).join("\n")}\n${howToWrite(waiting.at(-1).id)}`);
      if (open.length) parts.push(`These requests are still open. Do them, then close each one:\n${list(open)}\n${howToFinish(open[0].msg)}`);
      if (extra.length) parts.push(`This evidence no longer holds:\n${extra.map((e) => `  ${e}`).join("\n")}`);
      return parts.join("\n");
    },

    leftOpen({ open, unsorted, extra }) {
      const n = open.length + unsorted.length;
      const parts = [n && `${n} ${n === 1 ? "request is" : "requests are"} still open`, extra.length && "some evidence no longer holds"].filter(Boolean);
      return `wastebook: ${parts.join(", and ")}. Run "wastebook check" to see what.`;
    },

    finished({ state, session }) {
      const { idleAt } = state.session(session);
      const ends = [...state.ends.values()].filter((e) => e.closedAt > idleAt && state.messages.get(e.msg)?.session === session);
      return ends.length ? `wastebook: ${summary(ends)}. Run "wastebook" to see the evidence.` : null;
    },
  },
};
