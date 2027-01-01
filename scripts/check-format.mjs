import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const baseline = new Set(
  readFileSync(new URL("./format-baseline.txt", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter(Boolean),
);
const result = spawnSync(
  "prettier",
  ["--list-different", ...process.argv.slice(2)],
  { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
);
if (result.error) throw result.error;
if (![0, 1].includes(result.status)) process.exit(2);

const current = new Set(
  result.stdout.replaceAll("\\", "/").split(/\r?\n/).filter(Boolean),
);
for (const path of current.difference(baseline)) {
  console.error("Revisar formato:", path);
  process.exitCode = 1;
}
for (const path of baseline.difference(current)) {
  console.error("Retirar de scripts/format-baseline.txt:", path);
  process.exitCode = 1;
}
console.log("Archivos con formato pendiente:", current.size);
