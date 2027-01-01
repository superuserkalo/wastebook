// The record of one project: an append-only file of JSON lines.
//
// It lives inside the project, in a folder that ignores itself in git, because
// several agents run commands in a sandbox that may only write to the project.
//
// A project can come from a stranger, and git can bring in files at any time. So
// each line is signed with a key kept outside the project, and a line without a
// valid signature does not exist. Otherwise a repository could ship a "note from
// the user", and the agent would believe it. The file's name comes from the same
// key. Otherwise a repository could contain that file already, and git would
// commit the user's messages along with it.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { closeSync, constants, existsSync, lstatSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const { O_APPEND, O_CREAT, O_EXCL, O_NOFOLLOW, O_RDONLY, O_TRUNC, O_WRONLY } = constants;

/** An error whose message is meant for the person or agent who ran the command. */
export class UserError extends Error {}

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

export const dataDir = () => process.env.XDG_DATA_HOME || join(homedir(), ".local", "share");

/** Read or write a file without following a link that was put in its place. */
function withFile(file, flags, use) {
  const fd = openSync(file, flags | O_NOFOLLOW, 0o600);
  try {
    return use(fd);
  } finally {
    closeSync(fd);
  }
}

/** This user's signing key. Made on first use, and readable only by them. */
function signingKey(folder) {
  const file = join(dataDir(), folder.replace(/^\./, ""), "key");
  for (let tries = 0; tries < 20; tries++) {
    try {
      const key = readFileSync(file);
      if (key.length === 32) return key;
      sleep(10); // Another process is writing it right now.
    } catch (error) {
      if (error.code !== "ENOENT") throw new UserError(`The key in ${file} cannot be read (${error.code}).`);
      try {
        mkdirSync(dirname(file), { recursive: true });
        withFile(file, O_WRONLY | O_CREAT | O_EXCL, (fd) => writeSync(fd, randomBytes(32)));
      } catch (e) {
        if (e.code !== "EEXIST") throw new UserError(`The key in ${file} cannot be created (${e.code}). Run the install command first.`);
      }
    }
  }
  throw new UserError(`The key in ${file} is damaged. Delete it to start over.`);
}

const MAC = 22; // 128 bits in base64url.
const START = '{"mac":"';

export class Store {
  #key;

  /** @param {string} cwd @param {string} folder Name of the record's folder, such as ".loose-ends". */
  constructor(cwd, folder) {
    this.root = projectRoot(cwd, folder);
    this.folder = folder;
    this.dir = join(this.root, folder);
  }

  get file() {
    return join(this.dir, `log-${this.#hash("name").toString("hex").slice(0, 12)}.jsonl`);
  }

  #hash(text) {
    this.#key ??= signingKey(this.folder);
    return createHmac("sha256", this.#key).update(text).digest();
  }

  #sign(rest) {
    return this.#hash(rest).toString("base64url").slice(0, MAC);
  }

  #isOurs(line) {
    if (!line.startsWith(START) || line.length < START.length + MAC + 3) return false;
    const mac = Buffer.from(line.slice(START.length, START.length + MAC));
    const expected = Buffer.from(this.#sign(line.slice(START.length + MAC + 2)));
    return mac.length === expected.length && timingSafeEqual(mac, expected);
  }

  read() {
    let text;
    try {
      this.#checkFolder();
      text = withFile(this.file, O_RDONLY, (fd) => readFileSync(fd, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw this.#explain(error);
    }
    const events = [];
    for (const line of text.split("\n")) {
      if (!line || !this.#isOurs(line)) continue; // Cut short by a crash, or not written by this user.
      const { mac, ...event } = JSON.parse(line);
      events.push(event);
    }
    return events;
  }

  append(...events) {
    const at = Date.now();
    const lines = events.map((e) => {
      const rest = JSON.stringify({ at, ...e }).slice(1);
      return `${START}${this.#sign(rest)}",${rest}\n`;
    });
    try {
      this.#prepare();
      if (lines.length) withFile(this.file, O_WRONLY | O_CREAT | O_APPEND, (fd) => writeSync(fd, lines.join("")));
    } catch (error) {
      throw this.#explain(error);
    }
  }

  /** The folder must be a real one. A link could lead anywhere. */
  #checkFolder() {
    if (!lstatSync(this.dir).isDirectory()) throw new UserError(`${this.dir} is not a folder, so it was left alone.`);
  }

  #prepare() {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.#checkFolder();
    const ignore = join(this.dir, ".gitignore");
    try {
      if (withFile(ignore, O_RDONLY, (fd) => readFileSync(fd, "utf8")) === "*\n") return;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    withFile(ignore, O_WRONLY | O_CREAT | O_TRUNC, (fd) => writeSync(fd, "*\n"));
  }

  #explain(error) {
    if (error.code === "ELOOP") return new UserError(`A file in ${this.dir} is a link, so it was left alone.`);
    if (["EACCES", "EPERM", "EROFS"].includes(error.code)) return new UserError(`${this.dir} cannot be used (${error.code}).`);
    return error;
  }

  erase() {
    rmSync(this.file, { force: true });
  }

  /**
   * Run `fn` while no other process changes the record. Two agents can work in
   * one project, and a note must be handed to only one of them.
   */
  locked(fn) {
    try {
      this.#prepare();
    } catch (error) {
      throw this.#explain(error);
    }
    const lock = join(this.dir, "lock");
    const giveUp = Date.now() + 2000;
    let held = false;
    // After two seconds, carry on without it. That risks a duplicate. Stopping would hold up the agent.
    while (!held && Date.now() < giveUp) {
      try {
        mkdirSync(lock);
        held = true;
      } catch (error) {
        if (error.code !== "EEXIST") break;
        try {
          if (Date.now() - lstatSync(lock).mtimeMs > 5000) rmSync(lock, { recursive: true, force: true });
        } catch {
          // Released between the two calls.
        }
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
