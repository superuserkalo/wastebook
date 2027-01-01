// Evidence is something this tool saw for itself: a command it ran, a line it
// read, a page it fetched. What the agent says about its own work is recorded
// too, but as the agent's word and never as evidence.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";
import { UserError, newId } from "../vendor/loose-ends/src/index.js";

/** A change to these cannot change the result of a test. */
const PROSE = new Set([".md", ".txt", ".rst", ".adoc"]);
const SKIP = new Set(["node_modules", ".git", ".wastebook", ".loose-ends", "dist", "build", "target", ".next", ".venv", "venv", "__pycache__", "coverage"]);
const MAX_FILES = 50_000;

/** Runs, quotes and claims, which only Wastebook records. */
export function evidence(state) {
  const runs = new Map();
  const quotes = new Map();
  const claims = [];
  for (const e of state.events) {
    if (e.t === "run") runs.set(e.id, e);
    if (e.t === "quote") quotes.set(e.id, e);
    if (e.t === "fact") claims.push(e);
  }
  return { runs, quotes, claims };
}

export function projectFiles(root) {
  const git = spawnSync("git", ["ls-files", "-coz", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
  if (git.status === 0) return git.stdout.split("\0").filter(Boolean);
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (files.length >= MAX_FILES || SKIP.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) files.push(relative(root, path));
    }
  };
  walk(root);
  return files;
}

/** Files edited after `time`, leaving out prose. */
export function changedSince(root, time) {
  return projectFiles(root).filter((file) => {
    if (PROSE.has(extname(file).toLowerCase())) return false;
    try {
      return statSync(join(root, file)).mtimeMs > time;
    } catch {
      return false; // Deleted, or a broken link.
    }
  });
}

/** Run a command as the agent would, and record how it ended. */
export async function runCommand(engine, command) {
  const { store } = engine;
  const started = Date.now();
  const shown = command.length === 1 ? command[0] : command.map((part) => (/^[\w@%+=:,./-]+$/.test(part) ? part : `'${part.replaceAll("'", "'\\''")}'`)).join(" ");
  const child = spawn(shown, { shell: true, stdio: ["inherit", "pipe", "pipe"] });
  let tail = "";
  const keep = (stream) => (data) => {
    stream.write(data);
    tail = (tail + data).slice(-2000);
  };
  child.stdout.on("data", keep(process.stdout));
  child.stderr.on("data", keep(process.stderr));
  const code = await new Promise((done) => {
    child.on("error", () => done(127));
    child.on("close", (code, signal) => done(code ?? (signal ? 128 : 1)));
  });
  const cwd = relative(store.root, realpathSync(process.cwd())) || ".";
  return store.locked(() => {
    const { runs } = evidence(engine.state());
    const id = `r-${newId((x) => runs.has(`r-${x}`))}`;
    store.append({ t: "run", id, command: shown, cwd, code, started, ms: Date.now() - started, tail: lastLines(tail) });
    return { id, code, command: shown };
  });
}

const lastLines = (text) => text.replace(/\x1b\[[0-9;]*m/g, "").trim().split("\n").slice(-6).join("\n");

/** The newest run of the same command in the same folder. A later run replaces an earlier one. */
export function latestRun(runs, run) {
  return [...runs.values()].filter((r) => r.command === run.command && r.cwd === run.cwd).at(-1);
}

/** Find a line in a project file: "src/a.ts", "src/a.ts:12", and optionally the text it must hold. */
export function lookUp(root, pointer, has) {
  const [, path, line] = pointer.match(/^(.*?)(?::(\d+))?(?::\d+)?$/);
  const full = resolve(root, path);
  const inside = (p) => p === root || p.startsWith(root + sep);
  if (!inside(full)) throw new UserError(`${path} is outside this project.`);
  if (!existsSync(full) || !statSync(full).isFile()) throw new UserError(`There is no file ${path}.`);
  if (!inside(realpathSync(full))) throw new UserError(`${path} points outside this project.`);
  const file = relative(root, full);
  const text = readFileSync(full, "utf8");
  const lines = text.replace(/\n$/, "").split("\n");
  if (has) {
    const at = text.indexOf(has);
    if (at < 0) throw new UserError(`${file} does not contain "${has}".`);
    return { file, line: text.slice(0, at).split("\n").length, text: has, edited: statSync(full).mtimeMs };
  }
  if (!line) throw new UserError(`Say where in ${file}: add a line, as in ${file}:12, or the text with --has "…".`);
  if (Number(line) > lines.length || Number(line) < 1) throw new UserError(`${file} has ${lines.length} ${lines.length === 1 ? "line" : "lines"}, so there is no line ${line}.`);
  const found = lines[line - 1].trim();
  if (!found) throw new UserError(`${file}:${line} is an empty line.`);
  return { file, line: Number(line), text: found.slice(0, 200), edited: statSync(full).mtimeMs };
}

const plain = (html) =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&(quot|#34);/g, '"')
    .replace(/&(#39|#x27|apos);/gi, "'");
const flat = (text) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();

/** Fetch a page and check that it says exactly this. */
export async function quote(engine, url, words) {
  if (!/^https?:\/\//.test(url)) throw new UserError("The address has to start with https://.");
  let response;
  let body;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "wastebook" } });
    body = await response.text();
  } catch (error) {
    throw new UserError(`${url} could not be read (${error.cause?.code ?? error.message}).`);
  }
  if (!response.ok) throw new UserError(`${url} answered ${response.status}.`);
  const wanted = flat(words);
  if (!flat(plain(body)).includes(wanted) && !flat(body).includes(wanted)) throw new UserError(`${url} does not say "${words}".`);
  return engine.store.locked(() => {
    const { quotes } = evidence(engine.state());
    const id = `q-${newId((x) => quotes.has(`q-${x}`))}`;
    engine.store.append({ t: "quote", id, url, words });
    return { id };
  });
}

/** Turn --run, --file, --has and --quote into checked evidence, or say what is wrong with it. */
export function gather(engine, state, { run = [], file = [], has = [], quote: quoted = [] }, since = 0) {
  const { runs, quotes } = evidence(state);
  const { root } = engine.store;
  const proof = [];
  for (const id of run) {
    const r = runs.get(id);
    if (!r) throw new UserError(`There is no run "${id}". Runs come from: wastebook run -- <command>`);
    if (r.code !== 0) throw new UserError(`${id} (${r.command}) failed with exit code ${r.code}, so it proves nothing.`);
    if (r.at < since) throw new UserError(`${id} (${r.command}) ran before this was asked. Run it again.`);
    const changed = changedSince(root, r.at);
    if (changed.length) throw new UserError(`${some(changed)} changed after ${id}. Run it again: wastebook run -- ${r.command}`);
    proof.push({ kind: "run", id });
  }
  if (has.length > file.length) throw new UserError("--has goes with a --file.");
  file.forEach((pointer, i) => {
    const { edited, ...found } = lookUp(root, pointer, has[i]);
    proof.push({ kind: "file", ...found, ...(since && edited < since && { unchanged: true }) });
  });
  for (const id of quoted) {
    if (!quotes.has(id)) throw new UserError(`There is no quote "${id}". Quotes come from: wastebook quote <address> "exact words"`);
    proof.push({ kind: "quote", id });
  }
  return proof;
}

export const some = (files) => files.slice(0, 2).join(" and ") + (files.length > 2 ? ` and ${files.length - 2} more` : "");

/**
 * Look at recorded evidence again.
 * @returns {string[]} What no longer holds.
 */
export function recheck(root, state, proofs) {
  const { runs } = evidence(state);
  const problems = new Set();
  const seen = new Set();
  for (const p of proofs) {
    if (p.kind === "run" && runs.has(p.id)) {
      const run = latestRun(runs, runs.get(p.id));
      if (seen.has(run.id)) continue;
      seen.add(run.id);
      if (run.code !== 0) {
        problems.add(`${run.command} now fails. Fix it, then: wastebook run -- ${run.command}`);
        continue;
      }
      const changed = changedSince(root, run.at);
      if (changed.length) problems.add(`${some(changed)} changed after ${run.command} passed. Run it again: wastebook run -- ${run.command}`);
    }
    if (p.kind === "file") {
      const full = join(root, p.file);
      if (!existsSync(full)) problems.add(`${p.file} is gone, and it was the evidence for a finished request.`);
      else if (!readFileSync(full, "utf8").includes(p.text)) problems.add(`${p.file} no longer contains "${p.text}", which was the evidence for a finished request.`);
    }
  }
  return [...problems];
}
