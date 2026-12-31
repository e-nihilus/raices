import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregate,
  increases,
  summarize,
} from "../../../scripts/benchmark/statistics.ts";
import type { Scenario } from "../../../scripts/benchmark/scenario.mts";

test("la mediana usa las dos posiciones centrales y p95 exige veinte muestras por grupo", () => {
  assert.deepEqual(summarize([2, 10, 3]), { median: 3, p95: null });
  assert.deepEqual(summarize([6, 1, 7, 3]), { median: 4.5, p95: null });
  const values = Array.from({ length: 20 }, (_, i) => 20 - i);
  assert.equal(summarize(values.slice(1)).p95, null);
  assert.deepEqual(summarize(values), { median: 10.5, p95: 19 });
  assert.deepEqual(summarize([21, ...values]), { median: 11, p95: 20 });
  assert.throws(() => summarize([]));
  for (const n of [NaN, -1, Infinity]) assert.throws(() => summarize([n]));
});

function fixture(): Scenario {
  const measurement = {
    digest: "digest",
    integrity: {
      ids: "1",
      permissions: "2",
      sources: "3",
      search: "4",
      graph: "5",
    },
    bytes: 100,
    queries: 10,
    httpMs: 5,
    sqlMs: 2,
    readyMs: 6,
    searchMs: 0.1,
    graphMs: 0.2,
    inventoryMs: 1,
  };
  return {
    profile: "small",
    databaseBytes: 10,
    volume: {
      memories: 10,
      people: 20,
      links: 19,
      events: 10,
      longAudio: 1,
      seconds: 2340,
      audioBytes: 37440440,
      segments: 234,
      documents: 2,
      documentBytes: 36,
      corrections: 2,
      excluded: 1,
    },
    cold: measurement,
    warm: { ...measurement, httpMs: 1 },
    web: undefined,
    journey: undefined,
  };
}

test("el informe separa cachés, omite muestras individuales y señala aumentos", () => {
  const sample = fixture();
  const baseline = aggregate([sample, fixture()]);
  assert.equal(baseline.cold.httpMs.median, 5);
  assert.equal(baseline.warm.httpMs.median, 1);
  assert.equal("integrity" in baseline.cold, false);
  assert.equal("digest" in baseline.cold, false);
  sample.cold.queries++;
  sample.warm.bytes--;
  assert.deepEqual(increases(baseline, aggregate([sample])), [
    {
      mode: "cold",
      metric: "queries",
      statistic: "median",
      previous: 10,
      value: 11,
    },
  ]);
});

test("no se mezclan series con cambios de identidad, permisos, fuentes, resultados o relaciones", () => {
  for (const key of [
    "ids",
    "permissions",
    "sources",
    "search",
    "graph",
  ] as const) {
    const sample = fixture();
    sample.warm.integrity[key] = "distinto";
    assert.throws(() => aggregate([fixture(), sample]), /Identificadores/);
  }
  const changed = fixture();
  changed.cold.digest = "alterado";
  assert.throws(() => aggregate([fixture(), changed]), /Respuesta/);
});
