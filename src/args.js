import { UserError } from "../vendor/loose-ends/src/index.js";

/**
 * Read `--name value` pairs. Every option may be repeated.
 * @returns {{rest: string[], options: Record<string, string[]>}}
 */
export function readArgs(args, names) {
  const options = Object.fromEntries(names.map((n) => [n, []]));
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const [, name, inline] = args[i].match(/^--([a-z]+)(?:=([\s\S]*))?$/) ?? [];
    if (!name) {
      rest.push(args[i]);
      continue;
    }
    if (!options[name]) throw new UserError(`Unknown option --${name}. Use: ${names.map((n) => "--" + n).join(", ")}.`);
    const value = inline ?? args[++i];
    if (!value?.trim()) throw new UserError(`--${name} needs a value.`);
    options[name].push(value.trim());
  }
  return { rest, options };
}
