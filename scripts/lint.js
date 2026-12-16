import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

const roots = ["src", "scripts", "test", "gate-checks-proposed"];
const files = [];
for (const root of roots) {
  for (const name of await readdir(root)) {
    if (name.endsWith(".js") || name.endsWith(".mjs")) files.push(path.join(root, name));
  }
}
let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  if (result.status !== 0) failed += 1;
}
if (failed) {
  console.error(`${failed} file(s) failed node --check`);
  process.exit(1);
}
console.log(`node --check passed for ${files.length} files`);
