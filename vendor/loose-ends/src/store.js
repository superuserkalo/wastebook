// The record of one project: an append-only file of JSON lines.
//
// It lives inside the project, in a folder that ignores itself in git, because
// several agents run commands in a sandbox that may only write to the project.

import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const LETTERS = "abcdefghjkmnpqrstuvwxyz";
const LETTERS_AND_DIGITS = "abcdefghjkmnpqrstuvwxyz23456789";

/** The nearest folder above `cwd` that already has a record or is a git repository. */
export function projectRoot(cwd, folder) {
  const start = resolve(cwd);
  const home = homedir();
  for (let dir = start; ; dir = dirname(dir)) {
    if (dir !== home && (existsSync(join(dir, folder)) || existsSync(join(dir, ".git")))) return dir;
    if (dir === dirname(dir) || dir === home) return start;
  }
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export class Store {
  /** @param {string} cwd @param {string} folder Name of the record's folder, such as ".loose-ends". */
  constructor(cwd, folder) {
    this.root = projectRoot(cwd, folder);
    this.dir = join(this.root, folder);
    this.file = join(this.dir, "log.jsonl");
  }

  read() {
    let text;
    try {
      text = readFileSync(this.file, "utf8");
    } catch {
      return [];
    }
    const events = [];
    for (const line of text.split("\n")) {
      if (!line) continue;
      try {
        events.push(JSON.parse(line));
      } catch {
        // A line cut short by a crash or a full disk. The rest of the record is still good.
      }
    }
    return events;
  }

  append(...events) {
    if (!existsSync(this.dir)) {
      mkdirSync(this.dir, { recursive: true });
      writeFileSync(join(this.dir, ".gitignore"), "*\n");
    }
    const at = Date.now();
    appendFileSync(this.file, events.map((e) => JSON.stringify({ at, ...e }) + "\n").join(""));
  }

  erase() {
    rmSync(this.file, { force: true });
  }

  /**
   * Run `fn` while no other process changes the record. Two agents can work in
   * one project, and a note must be handed to only one of them.
   */
  locked(fn) {
    if (!existsSync(this.dir)) this.append();
    const lock = join(this.dir, "lock");
    const giveUp = Date.now() + 2000;
    let held = false;
    while (!held) {
      try {
        mkdirSync(lock);
        held = true;
      } catch {
        try {
          if (Date.now() - statSync(lock).mtimeMs > 5000) rmSync(lock, { recursive: true, force: true });
        } catch {
          continue; // Released between the two calls.
        }
        // Carrying on without the lock risks a duplicate. Stopping would hold up the agent.
        if (Date.now() > giveUp) break;
        sleep(15);
      }
    }
    try {
      return fn();
    } finally {
      if (held) rmSync(lock, { recursive: true, force: true });
    }
  }
}

/** A short id that is easy to type and always starts with a letter. */
export function newId(taken) {
  for (;;) {
    let id = LETTERS[Math.floor(Math.random() * LETTERS.length)];
    for (let i = 0; i < 2; i++) id += LETTERS_AND_DIGITS[Math.floor(Math.random() * LETTERS_AND_DIGITS.length)];
    if (!taken(id)) return id;
  }
}
