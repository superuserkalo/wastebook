// Careful edits to other programs' settings files.

import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { UserError } from "./store.js";

/** Write through a temporary file, so a crash cannot leave half a settings file. */
export function writeSafely(file, text) {
  const target = existsSync(file) ? realpathSync(file) : file;
  mkdirSync(dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.tmp`;
  const mode = existsSync(target) ? statSync(target).mode : 0o644;
  writeFileSync(temporary, text, { mode });
  renameSync(temporary, target);
}

export function readJson(file) {
  if (!existsSync(file)) return { data: {}, indent: 2, text: null };
  const text = readFileSync(file, "utf8");
  if (!text.trim()) return { data: {}, indent: 2, text };
  try {
    return { data: JSON.parse(text), indent: text.match(/^([ \t]+)\S/m)?.[1] ?? 2, text };
  } catch (error) {
    throw new UserError(`${file} is not plain JSON, so it was left alone (${error.message}).`);
  }
}

/**
 * Change a JSON file in place. The first time, the original is kept beside it,
 * unless `backup` is false.
 * @returns {boolean} Whether anything changed.
 */
export function editJson(file, name, change, { backup = true } = {}) {
  const { data, indent, text } = readJson(file);
  const before = JSON.stringify(data);
  change(data);
  if (JSON.stringify(data) === before) return false;
  const copy = `${file}.before-${name}`;
  if (backup && text !== null && !existsSync(copy)) copyFileSync(file, copy);
  writeSafely(file, JSON.stringify(data, null, indent) + "\n");
  return true;
}

export function removeFile(file) {
  if (!existsSync(file)) return false;
  rmSync(file);
  return true;
}

/** Put `block` between markers in a text file, replacing what an earlier version put there. */
export function writeBlock(file, name, block) {
  const [start, end] = [`<!-- ${name}:start -->`, `<!-- ${name}:end -->`];
  const old = existsSync(file) ? readFileSync(file, "utf8") : "";
  const kept = removeBlockFrom(old, start, end).trimEnd();
  writeSafely(file, `${kept}${kept ? "\n\n" : ""}${start}\n${block.trim()}\n${end}\n`);
}

function removeBlockFrom(text, start, end) {
  const from = text.indexOf(start);
  const to = text.indexOf(end);
  return from < 0 || to < from ? text : text.slice(0, from).trimEnd() + "\n" + text.slice(to + end.length).trimStart();
}
