import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { BIN, project, temporaryFolder } from "./helpers.js";

const brief = (p, id) => p.run("write", id, "--goal", "A blue theme with a test", "--ask", "Make the theme blue", "--ask", "Add a test");
const runId = (r) => r.out.match(/(r-\w{3}): passed/)[1];

test("from a rough message to a ledger of evidence", () => {
  const p = project();
  const told = p.hook("UserPromptSubmit", { prompt: "make the theme blue\n- add a tset for it" }).hookSpecificOutput.additionalContext;
  const [{ id }] = p.ledger();
  assert.ok(told.includes(`wastebook write ${id} --goal`));
  assert.match(p.hook("Stop").reason, /never written out/);

  const written = p.run("write", id, "--goal", "A blue theme", "--ask", "Make the theme blue", "--ask", "Add a test", "--found", "theme.js:1 | the theme is one constant", "--assume", "any blue will do");
  assert.match(written.out, /Check this against the message[\s\S]*add a tset for it/);
  assert.match(p.hook("Stop").reason, /still open[\s\S]*Make the theme blue/);

  p.write("theme.js", 'const theme = "blue";\n');
  assert.equal(p.run("done", `${id}.1`, "--file", "theme.js", "--has", '"blue"').code, 0);
  const r = runId(p.run("run", "--", "grep", "-q", "blue", "theme.js"));
  assert.equal(p.run("done", `${id}.2`, "--run", r).code, 0);
  assert.match(p.hook("Stop").systemMessage, /2 requests: 2 checked/);

  const { out } = p.run();
  assert.match(out, /A blue theme\n  assumed any blue will do\n  found   the theme is one constant \(theme.js:1\)/);
  assert.match(out, /checked  Make the theme blue\n\s+read theme.js:1: "blue"\n/);
  assert.match(out, /ran grep -q blue theme.js: passed in/);
  assert.match(p.run("list", "--md").out, /### A blue theme\n\n- \[x\] Make the theme blue \(checked\)/);
});

test("a request cannot be finished on the agent's word alone without saying so", () => {
  const p = project();
  const id = p.say();
  brief(p, id);
  const bare = p.run("done", `${id}.1`);
  assert.equal(bare.code, 1);
  assert.match(bare.err, /needs evidence/);
  assert.match(p.run("done", `${id}.1`, "--stated", "needs a human eye").out, /stated, not checked/);
  assert.equal(p.ledger()[0].requests[0].state, "stated");
  assert.match(p.run().out, /not checked: needs a human eye/);
});

test("a guess about the project is refused", () => {
  const p = project();
  const id = p.say();
  for (const [found, message] of [
    ["theme.js:9 | the theme", /theme.js has 2 lines, so there is no line 9/],
    ["src/nope.js:1 | the theme", /no file src\/nope.js/],
    ["theme.js | the theme", /Say where in theme.js/],
    ["theme.js:1", /what it tells you/],
  ]) {
    const r = p.run("write", id, "--goal", "x", "--ask", "y", "--found", found);
    assert.equal(r.code, 1);
    assert.match(r.err, message);
  }
  assert.equal(p.ledger()[0].requests.length, 0, "nothing is half written");
});

test("a failed run, an old run and an invented run are not evidence", () => {
  const p = project();
  p.run("run", "--", "true");
  const id = p.say();
  brief(p, id);
  const log = readFileSync(join(p.cwd, ".wastebook", readdirSync(join(p.cwd, ".wastebook")).find((f) => f.startsWith("log-"))), "utf8");
  const old = log.match(/"id":"(r-\w{3})"/)[1];
  const failed = p.run("run", "--", "exit 3");
  assert.equal(failed.code, 3, "passes on the exit code");
  for (const [run, message] of [
    [failed.out.match(/r-\w{3}/)[0], /failed with exit code 3/],
    [old, /ran before this was asked/],
    ["r-zzz", /no run "r-zzz"/],
  ]) {
    assert.match(p.run("done", `${id}.1`, "--run", run).err, message);
  }
});

test("an edit after the tests passed makes the evidence out of date, until they pass again", () => {
  const p = project();
  const id = p.say();
  brief(p, id);
  const r = runId(p.run("run", "--", "grep -q theme theme.js"));
  p.run("done", `${id}.1`, "--run", r);
  p.run("done", `${id}.2`, "--run", r);
  p.write("README.md", "notes", -1);
  assert.equal(p.run("check").code, 0, "prose does not matter");

  p.write("theme.js", "broken", -1);
  assert.match(p.run("check").out, /theme.js changed after grep -q theme theme.js passed/);
  assert.match(p.hook("Stop").reason, /evidence no longer holds/);

  p.run("run", "--", "grep -q theme theme.js");
  assert.match(p.run("check").out, /grep -q theme theme.js now fails/);

  p.write("theme.js", "theme", 0);
  p.run("run", "--", "grep -q theme theme.js");
  assert.match(p.run("check").out, /still holds/);
  assert.equal(p.hook("Stop")?.decision, undefined);
});

test("evidence in a file is read again before the agent stops", () => {
  const p = project();
  const id = p.say();
  brief(p, id);
  p.run("done", `${id}.1`, "--file", "theme.js:1");
  p.run("skip", `${id}.2`, "no test setup here");
  assert.match(p.run().out, /has not changed since you asked/);
  p.write("theme.js", "gone");
  assert.match(p.hook("Stop").reason, /no longer contains/);
});

test("files outside the project cannot be read", () => {
  const p = project();
  const outside = join(temporaryFolder(), "secret.txt");
  writeFileSync(outside, "secret\n");
  symlinkSync(outside, join(p.cwd, "link.txt"));
  for (const path of ["../../etc/hosts:1", outside + ":1", "link.txt:1"]) {
    assert.match(p.run("fact", "x", "--file", path).err, /outside this project|no file/);
  }
});

test("a quote has to be on the page", async () => {
  const server = createServer((req, res) => {
    res.writeHead(req.url === "/gone" ? 404 : 200, { "content-type": "text/html" });
    res.end("<p>The limit is <b>100 requests</b> per&nbsp;minute &amp; no more.</p>");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const p = project();
  const quote = (...args) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, [BIN, "quote", ...args], { cwd: p.cwd });
      let out = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (out += d));
      child.on("close", () => resolve(out));
    });
  const [good, bad, gone] = await Promise.all([quote(url, "100 requests per minute & no more"), quote(url, "1000 requests"), quote(url + "/gone", "x")]);
  server.close();
  assert.match(good, /^q-\w{3}: the page says that/);
  assert.match(bad, /does not say "1000 requests"/);
  assert.match(gone, /answered 404/);
  assert.equal(p.run("fact", "The limit is 100 a minute", "--quote", good.slice(0, 5)).code, 0);
  assert.match(p.run().out, /Facts the agent relied on\n  The limit is 100 a minute\n    read http/);
});

test("commands that start programs or reach the network are not pre-approved", () => {
  const home = temporaryFolder();
  const env = { HOME: home, CLAUDE_CONFIG_DIR: "", XDG_DATA_HOME: "", LOOSE_ENDS_BIN_DIR: "" };
  const p = project();
  assert.equal(p.run("install", "claude", { env }).code, 0);
  const settings = JSON.parse(readFileSync(join(home, ".claude/settings.json"), "utf8"));
  assert.ok(settings.permissions.allow.includes("Bash(wastebook done:*)"));
  for (const c of ["run", "quote", "polish"]) assert.ok(!settings.permissions.allow.some((a) => a.includes(`wastebook ${c}`)), c);
  assert.ok(existsSync(join(home, ".local/share/wastebook/vendor/loose-ends/src/index.js")));
  assert.equal(p.run("uninstall", { env }).code, 0);
  assert.equal(readFileSync(join(home, ".claude/settings.json"), "utf8"), "{}\n");
});

test("it says so when Loose Ends is connected as well", () => {
  const home = temporaryFolder();
  const env = { HOME: home, CLAUDE_CONFIG_DIR: "", XDG_DATA_HOME: "", LOOSE_ENDS_BIN_DIR: "" };
  const p = project();
  mkdirSync(join(home, ".claude"));
  writeFileSync(join(home, ".claude/settings.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: `'${home}/.local/bin/loose-ends' hook claude` }] }] } }));
  assert.match(p.run("install", "claude", { env }).out, /Run "loose-ends uninstall"/);
});

test("polish asks an installed agent, and moves on when one cannot answer", () => {
  const bin = temporaryFolder();
  const fake = (name, body) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  fake("claude", 'echo "usage limit reached" >&2; exit 1');
  fake("codex", 'cat >/dev/null; [ "$WASTEBOOK_OFF" = 1 ] && echo "Make the theme blue."');
  const env = { PATH: `${bin}:/usr/bin:/bin` };
  const p = project();
  assert.equal(p.run("polish", { input: "make teh theme bleu", env }).out, "Make the theme blue.\n");
  assert.match(p.run("polish", "--with", "claude", "x", { env }).err, /Claude Code: usage limit reached/);
  assert.match(p.run("polish", "--with", "nope", "x", { env }).err, /--with takes one of/);
});

test("it works in a folder without git", () => {
  const p = project();
  const cwd = temporaryFolder();
  mkdirSync(join(cwd, "node_modules"));
  writeFileSync(join(cwd, "a.js"), "a\n");
  const r = runId(p.run("run", "--", "true", { cwd }));
  assert.equal(p.run("fact", "a exists", "--run", r, { cwd }).code, 0);
});

test("every command ends cleanly", () => {
  const p = project();
  const clean = (...args) => {
    const r = p.run(...args);
    assert.deepEqual([r.code, r.err], [0, ""], args.join(" "));
    return r.out;
  };
  const views = [[], ["--json"], ["--md"], ["list", "--json"], ["check"], ["status"], ["rules"], ["help"], ["--version"]];
  for (const args of views) clean(...args);
  const id = p.say();
  clean("write", id, "--goal", "x", "--ask", "a", "--ask", "b", "--ask", "c", "--ask", "d");
  const r = runId({ out: clean("run", "--", "true") });
  clean("done", `${id}.1`, "--run", r);
  clean("done", `${id}.2`, "--stated", "needs a human eye");
  clean("skip", `${id}.3`, "not needed");
  clean("wait", `${id}.4`, "which one?");
  clean("fact", "the theme is light", "--file", "theme.js:1");
  clean("show", id);
  for (const args of views) clean(...args);
  clean("clear");
});
