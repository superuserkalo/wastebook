import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const BIN = fileURLToPath(new URL("../bin/wastebook.js", import.meta.url));
export const temporaryFolder = () => realpathSync(mkdtempSync(join(tmpdir(), "wastebook-")));

// Keep the signing key and the error log of these tests out of the real home folder.
process.env.XDG_DATA_HOME = temporaryFolder();

/** A project with one source file, and shortcuts for what a user and an agent do in it. */
export function project(files = { "theme.js": 'const theme = "light";\nexport default theme;\n' }) {
  const cwd = temporaryFolder();
  spawnSync("git", ["init", "-q"], { cwd });
  const write = (name, text, secondsAgo = 0) => {
    const file = join(cwd, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    const at = Date.now() / 1000 - secondsAgo;
    utimesSync(file, at, at);
  };
  for (const [name, text] of Object.entries(files)) write(name, text, 60);

  const run = (...args) => {
    const options = typeof args.at(-1) === "object" ? args.pop() : {};
    const r = spawnSync(process.execPath, [BIN, ...args], { cwd: options.cwd ?? cwd, input: options.input ?? "", encoding: "utf8", env: { ...process.env, ...options.env } });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const hook = (event, extra = {}) => {
    const { out } = run("hook", "claude", { input: JSON.stringify({ hook_event_name: event, session_id: "s", cwd, ...extra }) });
    return out ? JSON.parse(out) : null;
  };
  const ledger = () => JSON.parse(run("list", "--json").out);
  return {
    cwd,
    write,
    run,
    hook,
    ledger,
    /** Send a message that holds several requests. Returns its id. */
    say(prompt = "uh make the theme dark no wait make it blue\n- and add a tset for it") {
      hook("UserPromptSubmit", { prompt });
      return ledger().at(-1).id;
    },
  };
}
