// OpenCode and Pi load a JavaScript file instead of running a command. Theirs
// calls the command and translates, so the logic stays in one place.

/** Source code for a function that asks the command what to say. */
export const ask = (bin, id) => `import { spawn } from "node:child_process";

/** Ask the command what to say. Whatever goes wrong, the agent carries on. */
function ask(payload) {
  return new Promise((resolve) => {
    const child = spawn(${JSON.stringify(bin)}, ["hook", ${JSON.stringify(id)}], { stdio: ["pipe", "pipe", "ignore"] });
    const timer = setTimeout(() => child.kill(), 10_000);
    let out = "";
    child.stdout.on("data", (data) => (out += data));
    child.on("error", () => resolve({}));
    child.on("close", () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(out));
      } catch {
        resolve({});
      }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(payload));
  });
}
`;

export const read = (event, p) => p;
export const write = (event, kind, result) => result;
