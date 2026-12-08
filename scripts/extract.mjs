import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = JSON.parse(readFileSync(path.join(root, "upstream/source.json")));
const checkout = path.resolve(process.argv[2] || path.join(root, "../firefox"));
const check = process.argv[3] === "--check";
const output = path.join(root, "upstream/firefox");
const git = (...args) => execFileSync("git", ["-C", checkout, ...args]);
if (git("rev-parse", `${source.tag}^{commit}`).toString().trim() !== source.commit) {
  throw new Error("Tag does not match the pinned commit in upstream/source.json");
}
const files = new Set();
for (const entry of git("ls-tree", "-rz", source.commit, "--", ...source.paths).toString().split("\0").filter(Boolean)) {
  const [meta, name] = entry.split("\t");
  const [mode, type, hash] = meta.split(" ");
  if (type !== "blob" || !["100644", "100755"].includes(mode)) throw new Error(`Not a plain source file: ${name}`);
  files.add(name);
  const destination = path.join(output, name);
  if (!check) {
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, git("cat-file", "blob", hash));
  }
  const content = readFileSync(destination);
  const actual = createHash("sha1").update(`blob ${content.length}\0`).update(content).digest("hex");
  if (actual !== hash) throw new Error(`Snapshot differs from Firefox: ${name}`);
}
for (const item of source.paths) {
  if (![...files].some(name => name === item || name.startsWith(`${item}/`))) throw new Error(`Missing upstream path: ${item}`);
}
if (existsSync(output)) {
  for (const entry of readdirSync(output, { recursive: true, withFileTypes: true })) {
    const name = path.relative(output, path.join(entry.parentPath, entry.name));
    if (!entry.isDirectory() && !files.has(name)) throw new Error(`Unexpected file in reference tree: ${name}`);
  }
}
console.log(`Verified ${files.size} Firefox source files at ${source.commit}`);
