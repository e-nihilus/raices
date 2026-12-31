import { aggregate, metrics, increases } from "./statistics.ts";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, accessSync } from "node:fs";
import { resolve } from "node:path";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { parseArgs } from "node:util";
import { profiles } from "./library.ts";
import type { Scenario } from "./scenario.mts";

const {
  values: { out, compare, web, samples, journey },
} = parseArgs({
  options: {
    journey: { type: "string" },
    samples: { type: "string" },
    out: { type: "string" },
    compare: { type: "string" },
    web: { type: "string" },
  },
});
if (web) accessSync(resolve(web, "index.html"));
const environment = {
  platform: platform() + " " + release() + " " + arch(),
  cpu: cpus()[0]?.model,
  threads: cpus().length,
  ramBytes: totalmem(),
  node: process.version,
  sqlite: process.versions.sqlite,
  network: "HTTP 127.0.0.1",
  database: "SQLite WAL",
  viewport: web ? "390x844" : null,
};
const repetitions = Number(samples ?? 1);
assert(
  Number.isSafeInteger(repetitions) && repetitions >= 1 && repetitions <= 100,
  "Usa entre 1 y 100 muestras",
);
const version = samples === undefined ? 1 : 2;
const previous = compare
  ? JSON.parse(readFileSync(compare, "utf8"))
  : undefined;
if (compare) {
  assert(
    [1, version].includes(previous.version),
    "Versión del banco incompatible",
  );
  if (previous.version === 2)
    assert.equal(previous.samples, repetitions, "Número de muestras distinto");
  assert.deepEqual(
    previous.environment,
    environment,
    "El entorno de referencia es diferente",
  );
  assert.deepEqual(
    previous.results.map((r: Scenario) => r.profile),
    Object.keys(profiles),
  );
}
function execute(profile: string) {
  // New process per size. Do not inherit credentials, .env, database or API destinations.
  const text = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/benchmark/scenario.mts",
      profile,
      ...(web ? [resolve(web)] : []),
      ...(journey ? [journey] : []),
    ],
    {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        TMPDIR: process.env.TMPDIR,
        M0_TOOLS: process.env.M0_TOOLS,
        BENCHMARK_HANDS_FREE: process.env.BENCHMARK_HANDS_FREE,
        PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH,
      },
    },
  );
  const result: Scenario = JSON.parse(text);
  assert.equal(result.profile, profile);
  return result;
}
if (journey) {
  assert(
    web &&
      !samples &&
      !compare &&
      ["poll", "interactions", "lists", "tree"].includes(journey),
    "Usa --web con --journey poll, lists, tree o interactions",
  );
  const result = execute("large");
  assert(result.journey?.journey === journey);
  const report = {
    version: 2,
    createdAt: new Date().toISOString(),
    environment,
    volume: result.volume,
    profile: result.profile,
    ...result.journey,
  };
  console.log(JSON.stringify(report));
  if (out)
    writeFileSync(out, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  process.exit(0);
}
const results: (Scenario | ReturnType<typeof aggregate>)[] = [];
for (const profile of Object.keys(profiles)) {
  const batch: Scenario[] = [];
  const reference = previous?.results[results.length];
  for (let i = 0; i < repetitions; i++) {
    const result = execute(profile);
    if (reference) {
      assert.deepEqual(result.volume, reference.volume);
      assert.equal(
        result.web?.chromium,
        previous.version === 1 ? reference.web?.chromium : reference.chromium,
      );
      for (const mode of ["cold", "warm"] as const) {
        if (previous.version === 2)
          assert.deepEqual(result[mode].integrity, reference.integrity);
        assert.equal(
          result[mode].digest,
          previous.version === 1 ? reference[mode].digest : reference.digest,
          "La respuesta de /library ha cambiado",
        );
      }
    }
    batch.push(result);
    if (repetitions > 1) console.error(profile, i + 1, "/", repetitions);
  }
  if (version === 2) {
    const summary = aggregate(batch);
    if (previous?.version === 2) {
      const alerts = increases(reference, summary);
      if (alerts.length)
        console.warn(
          profile,
          "Aumentos frente a la referencia",
          JSON.stringify(alerts),
        );
      if (alerts.some((change) => ["bytes", "queries"].includes(change.metric)))
        process.exitCode = 1;
    }
    results.push(summary);
    console.log(
      profile,
      JSON.stringify({ cold: summary.cold, warm: summary.warm }),
    );
    continue;
  }
  const result = batch[0];
  results.push(result);
  for (const mode of ["cold", "warm"] as const) {
    const current = metrics(result, mode);
    const before = reference && metrics(reference, mode);
    const delta =
      before &&
      Object.fromEntries(
        Object.entries(current).map(([k, value]) => [
          k,
          Number((value - before[k]).toFixed(3)),
        ]),
      );
    console.log(profile, mode, JSON.stringify({ ...current, delta }));
  }
}
if (out)
  writeFileSync(
    out,
    JSON.stringify(
      {
        version,
        samples: version === 2 ? repetitions : undefined,
        createdAt: new Date().toISOString(),
        environment,
        results,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
