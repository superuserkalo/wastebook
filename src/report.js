// The ledger as people read it.

import { evidence, latestRun } from "./evidence.js";

const seconds = (ms) => (ms < 950 ? `${ms} ms` : `${Math.round(ms / 1000)} s`);

export function describe(state, p) {
  const { runs, quotes } = evidence(state);
  if (p.kind === "run") {
    const run = latestRun(runs, runs.get(p.id));
    return run.code === 0 ? `ran ${run.command}: passed in ${seconds(run.ms)}` : `ran ${run.command}: FAILED with exit code ${run.code}`;
  }
  if (p.kind === "file") return `read ${p.file}:${p.line}: ${p.text}${p.unchanged ? " (this file has not changed since you asked)" : ""}`;
  const q = quotes.get(p.id);
  return `read ${q.url}: "${q.words}"`;
}

/** How sure the record is: "checked", "stated", or the state of an unfinished request. */
export function grade(end) {
  if (end.state !== "done") return end.state;
  return end.proof?.length ? "checked" : "stated";
}

export function summary(ends) {
  const count = (g) => ends.filter((e) => grade(e) === g).length;
  const parts = [
    [count("checked"), "checked"],
    [count("stated"), "on the agent's word"],
    [count("skipped"), "skipped"],
    [count("waiting"), "waiting for you"],
    [count("open"), "open"],
  ];
  return `${ends.length} ${ends.length === 1 ? "request" : "requests"}: ${parts.filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(", ")}`;
}

/** One entry per message that asked for something. */
export function entries(state) {
  const copies = new Map(state.events.filter((e) => e.t === "copy").map((e) => [e.msg, e]));
  return [...state.messages.values()]
    .map((message) => ({ message, copy: copies.get(message.id), ends: state.endsOf(message.id) }))
    .filter(({ message, ends }) => ends.length || (message.sort && !message.sorted));
}

const LABEL = { checked: "checked", stated: "stated", skipped: "skipped", waiting: "waiting", open: "open" };

export function text(state, { bold, dim }) {
  const out = [];
  for (const { message, copy, ends } of entries(state)) {
    out.push(bold(copy?.goal ?? `"${message.text.replace(/\s+/g, " ").trim().slice(0, 90)}"`));
    if (!message.sorted && message.sort) out.push(`  ${message.id.padEnd(8)}not written out yet`);
    for (const note of copy?.assumed ?? []) out.push(`  assumed ${note}`);
    for (const f of copy?.found ?? []) out.push(dim(`  found   ${f.says} (${f.file}:${f.line})`));
    for (const e of ends) {
      out.push(`  ${e.id.padEnd(8)}${LABEL[grade(e)].padEnd(9)}${e.text}`);
      for (const p of e.proof ?? []) out.push(dim(`${" ".repeat(19)}${describe(state, p)}`));
      if (e.note) out.push(dim(`${" ".repeat(19)}${grade(e) === "stated" ? "not checked: " : ""}${e.note}`));
    }
    out.push("");
  }
  const { claims } = evidence(state);
  if (claims.length) {
    out.push(bold("Facts the agent relied on"));
    for (const c of claims) {
      out.push(`  ${c.text}`);
      for (const p of c.proof) out.push(dim(`    ${describe(state, p)}`));
    }
    out.push("");
  }
  return out;
}

export function markdown(state) {
  const out = [];
  const code = (s) => "`" + s.replaceAll("`", "'") + "`";
  for (const { message, copy, ends } of entries(state)) {
    out.push(`### ${copy?.goal ?? message.text.replace(/\s+/g, " ").trim().slice(0, 90)}`, "");
    for (const e of ends) {
      const how = (e.proof ?? []).map((p) => code(describe(state, p)));
      if (e.note) how.push(grade(e) === "stated" ? `not checked: ${e.note}` : e.note);
      out.push(`- [${e.state === "done" ? "x" : " "}] ${e.text} (${LABEL[grade(e)]})${how.length ? `\n  ${how.join("\n  ")}` : ""}`);
    }
    if (copy?.assumed?.length) out.push("", "Assumed:", ...copy.assumed.map((a) => `- ${a}`));
    out.push("");
  }
  return out.join("\n").trim();
}
