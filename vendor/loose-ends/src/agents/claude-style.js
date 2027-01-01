// Claude Code set the format for hooks, and several agents adopted it. They
// differ in where the settings live and in the names of the events.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { editJson, readJson } from "../files.js";

const home = (...parts) => join(homedir(), ...parts);

/** True for a hook this tool installed, wherever it was installed from. */
const isOurs = (name) => (hook) => typeof hook?.command === "string" && new RegExp(`[/\\\\]${name}['"]? hook `).test(hook.command);

function addHooks(hooks, name, entries) {
  removeHooks(hooks, name);
  for (const [event, hook] of Object.entries(entries)) {
    (hooks[event] ??= []).push({ hooks: [{ type: "command", ...hook }] });
  }
}

function removeHooks(hooks, name) {
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue;
    const kept = groups
      .map((g) => (Array.isArray(g?.hooks) ? { ...g, hooks: g.hooks.filter((h) => !isOurs(name)(h)) } : g))
      .filter((g) => !Array.isArray(g?.hooks) || g.hooks.length);
    if (kept.length) hooks[event] = kept;
    else delete hooks[event];
  }
}

function claudeStyle({ id, name, bin, dir, file, events, seconds = 1, next, onInstall, onUninstall, ignore }) {
  const names = { prompt: "UserPromptSubmit", tool: "PostToolUse", stop: "Stop", ...events };
  const kinds = Object.fromEntries(Object.entries(names).map(([kind, event]) => [event, kind]));
  return {
    id,
    name,
    bin,
    dir,
    next,
    install({ command, name: tool, agentCommands }) {
      editJson(file(), tool, (data) => {
        const timeout = 10 * seconds;
        addHooks((data.hooks ??= {}), tool, {
          [names.prompt]: { command: command(id), timeout },
          [names.tool]: { command: command(id), timeout },
          [names.stop]: { command: command(id), timeout },
        });
        onInstall?.(data, tool, agentCommands);
      });
      return [file()];
    },
    uninstall({ name: tool }) {
      if (!existsSync(file())) return [];
      const changed = editJson(file(), tool, (data) => {
        if (data.hooks) removeHooks(data.hooks, tool);
        if (data.hooks && !Object.keys(data.hooks).length) delete data.hooks;
        onUninstall?.(data, tool);
      }, { backup: false });
      return changed ? [file()] : [];
    },
    installed({ name: tool }) {
      const { data } = readJson(file());
      return (data.hooks?.[names.stop] ?? []).some((g) => g?.hooks?.some(isOurs(tool)));
    },
    read(event, p) {
      const kind = kinds[p.hook_event_name];
      // Subagents run the same hooks. The list belongs to the agent the user talks to.
      if (!kind || p.agent_id || ignore?.(p)) return null;
      return { kind, session: p.session_id, cwd: p.cwd, text: p.prompt };
    },
    write(event, kind, { text, keepGoing, notice }) {
      if (kind === "stop") {
        if (keepGoing) return { decision: "block", reason: keepGoing };
        return notice ? { systemMessage: notice } : null;
      }
      return text ? { hookSpecificOutput: { hookEventName: names[kind], additionalContext: text } } : null;
    },
  };
}

export const claude = claudeStyle({
  id: "claude",
  name: "Claude Code",
  bin: "claude",
  dir: () => process.env.CLAUDE_CONFIG_DIR || home(".claude"),
  file: () => join(claude.dir(), "settings.json"),
  // Cursor can also run Claude Code's hooks. It has its own adapter.
  ignore: (p) => Boolean(p.cursor_version),
  onInstall(data, tool, agentCommands) {
    const allow = ((data.permissions ??= {}).allow ??= []);
    for (const c of agentCommands) {
      const rule = `Bash(${tool} ${c}:*)`;
      if (!allow.includes(rule)) allow.push(rule);
    }
  },
  onUninstall(data, tool) {
    const allow = data.permissions?.allow;
    if (!allow) return;
    data.permissions.allow = allow.filter((rule) => !String(rule).startsWith(`Bash(${tool} `));
    if (!data.permissions.allow.length) delete data.permissions.allow;
    if (!Object.keys(data.permissions).length) delete data.permissions;
  },
});

export const codex = claudeStyle({
  id: "codex",
  name: "Codex",
  bin: "codex",
  dir: () => process.env.CODEX_HOME || home(".codex"),
  file: () => join(codex.dir(), "hooks.json"),
  next: "Open Codex, run /hooks, and trust the new hooks. Codex skips them until you do.",
});

export const droid = claudeStyle({
  id: "droid",
  name: "Droid",
  bin: "droid",
  dir: () => home(".factory"),
  file: () => join(droid.dir(), "settings.json"),
});

export const gemini = claudeStyle({
  id: "gemini",
  name: "Gemini CLI",
  bin: "gemini",
  dir: () => home(".gemini"),
  file: () => join(gemini.dir(), "settings.json"),
  events: { prompt: "BeforeAgent", tool: "AfterTool", stop: "AfterAgent" },
  seconds: 1000, // Gemini counts timeouts in milliseconds.
});

export const devin = claudeStyle({
  id: "devin",
  name: "Devin (Windsurf)",
  bin: "devin",
  dir: () => home(".config", "devin"),
  file: () => join(devin.dir(), "config.json"),
});
