// Copies a release of loose-ends into vendor/, so installing Wastebook needs
// nothing but Node.
//
//   npm run vendor                  the version named in package.json, from GitHub
//   npm run vendor -- ../loose-ends a folder, while working on both
//   npm run vendor -- --check       fail if vendor/ differs from that version

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const target = join(root, "vendor", "loose-ends");
const parts = ["src", "package.json", "LICENSE"];
const args = process.argv.slice(2);
const check = args.includes("--check");
const folder = args.find((a) => !a.startsWith("--"));

const source = folder ?? mkdtempSync(join(tmpdir(), "loose-ends-"));
if (!folder) {
  const { looseEnds } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const url = `https://github.com/superuserkalo/loose-ends/archive/refs/tags/v${looseEnds}.tar.gz`;
  const archive = join(source, "release.tar.gz");
  execFileSync("curl", ["-fsSL", url, "-o", archive]);
  execFileSync("tar", ["xzf", archive, "-C", source, "--strip-components=1"]);
}

if (check) {
  for (const part of parts) execFileSync("diff", ["-r", join(source, part), join(target, part)], { stdio: "inherit" });
  console.log("vendor/loose-ends matches the release.");
} else {
  rmSync(target, { recursive: true, force: true });
  for (const part of parts) if (existsSync(join(source, part))) cpSync(join(source, part), join(target, part), { recursive: true });
  console.log("vendor/loose-ends updated.");
}
