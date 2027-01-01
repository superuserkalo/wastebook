// Puts the tool in a fixed place, so hooks keep working after an update, and
// adds the hooks to each agent.

import { chmodSync, cpSync, existsSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { agents, findAgent } from "./agents/index.js";
import { UserError } from "./engine.js";
import { writeSafely } from "./files.js";

const binDir = () => process.env.LOOSE_ENDS_BIN_DIR || join(homedir(), ".local", "bin");
const dataDir = () => process.env.XDG_DATA_HOME || join(homedir(), ".local", "share");
const shell = (text) => `'${text.replaceAll("'", "'\\''")}'`;

export function paths(profile) {
  return { bin: join(binDir(), profile.name), runtime: join(dataDir(), profile.name) };
}

export function onPath(name) {
  return (process.env.PATH ?? "").split(delimiter).some((dir) => dir && existsSync(join(dir, name)));
}

/** What an adapter needs to know about the tool it installs. */
function tool(profile) {
  const { bin } = paths(profile);
  return { name: profile.name, bin, agentCommands: profile.agentCommands, command: (agent) => `${shell(bin)} hook ${agent}` };
}

/** Copy the program to its own folder and put a command on the PATH. */
export function installProgram(profile) {
  const source = profile.packageRoot ?? dirname(dirname(fileURLToPath(import.meta.url)));
  const { bin, runtime } = paths(profile);
  // Installing from the installed copy. Compare real paths, or a symlink on the way would make it delete itself.
  const inPlace = existsSync(runtime) && realpathSync(source) === realpathSync(runtime);
  if (!inPlace) {
    rmSync(runtime, { recursive: true, force: true });
    for (const part of ["bin", "src", "vendor", "package.json", "LICENSE"]) {
      if (existsSync(join(source, part))) cpSync(join(source, part), join(runtime, part), { recursive: true });
    }
  }
  // Apps opened from the dock do not see the shell's PATH, so the command remembers where Node is.
  // Without Node it does nothing, because a broken hook must not block an agent.
  writeSafely(
    bin,
    `#!/bin/sh
node=${shell(process.execPath)}
[ -x "$node" ] || node=$(command -v node) || { echo "${profile.name}: Node.js was not found" >&2; exit 1; }
exec "$node" ${shell(join(runtime, "bin", `${profile.name}.js`))} "$@"
`,
  );
  chmodSync(bin, 0o755);
  return bin;
}

export const isPresent = (agent) => existsSync(agent.dir()) || onPath(agent.bin);

function choose(ids) {
  return ids.map((id) => {
    const agent = findAgent(id);
    if (!agent) throw new UserError(`"${id}" is not an agent this can hook into. Choose from: ${agents.map((a) => a.id).join(", ")}.`);
    return agent;
  });
}

export function install(profile, ids) {
  const chosen = ids.length ? choose(ids) : agents.filter(isPresent);
  const bin = installProgram(profile);
  const results = chosen.map((agent) => {
    try {
      return { agent, files: agent.install(tool(profile)) };
    } catch (error) {
      return { agent, error };
    }
  });
  return { bin, results, onPath: onPath(profile.name) };
}

export function uninstall(profile, ids) {
  const chosen = ids.length ? choose(ids) : agents;
  const results = chosen.map((agent) => {
    try {
      return { agent, files: agent.uninstall(tool(profile)) };
    } catch (error) {
      return { agent, error };
    }
  });
  const { bin, runtime } = paths(profile);
  const everything = !ids.length && results.every((r) => !r.error);
  if (everything) {
    if (existsSync(bin) && readFileSync(bin, "utf8").includes(runtime)) rmSync(bin);
    rmSync(runtime, { recursive: true, force: true });
  }
  return { results, everything };
}

export function status(profile) {
  return agents.map((agent) => {
    let installed = false;
    let error;
    try {
      installed = agent.installed(tool(profile));
    } catch (e) {
      error = e;
    }
    return { agent, present: isPresent(agent), installed, error };
  });
}
