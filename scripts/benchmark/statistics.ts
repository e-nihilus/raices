import assert from "node:assert/strict";
import type { Scenario } from "./scenario.mts";

export const minimumP95 = 20;
export function summarize(values: number[]) {
  assert(
    values.length > 0 && values.every((n) => Number.isFinite(n) && n >= 0),
    "Muestras inválidas",
  );
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return {
    median:
      values.length % 2
        ? sorted[mid]
        : Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(6)),
    p95:
      values.length >= minimumP95
        ? sorted[Math.ceil(values.length * 0.95) - 1]
        : null,
  };
}

export function metrics(
  sample: Scenario,
  mode: "cold" | "warm",
): Record<string, number> {
  const { digest, integrity, ...node } = sample[mode];
  const ui = sample.web?.[mode];
  return ui
    ? { ...node, webReadyMs: ui.readyMs, webSearchMs: ui.searchMs }
    : node;
}

export function aggregate(samples: Scenario[]) {
  assert(samples.length);
  const first = samples[0];
  const {
    profile,
    volume,
    cold: { digest, integrity },
  } = first;
  const chromium = first.web?.chromium;
  for (const sample of samples) {
    assert.equal(sample.profile, profile);
    assert.deepEqual(sample.volume, volume);
    assert.equal(sample.web?.chromium, chromium);
    for (const mode of ["cold", "warm"] as const) {
      assert.deepEqual(
        sample[mode].integrity,
        integrity,
        "Identificadores, permisos, fuentes o resultados diferentes",
      );
      assert.equal(
        sample[mode].digest,
        digest,
        "Respuesta de biblioteca o inventario diferente",
      );
    }
  }
  function summarizeMode(mode: "cold" | "warm") {
    const rows = samples.map((s) => metrics(s, mode));
    return Object.fromEntries(
      Object.keys(rows[0]).map((key) => [
        key,
        summarize(rows.map((row) => row[key])),
      ]),
    );
  }
  return {
    profile,
    volume,
    chromium,
    digest,
    integrity,
    cold: summarizeMode("cold"),
    warm: summarizeMode("warm"),
  };
}

type Summary = ReturnType<typeof aggregate>;
export function increases(before: Summary, after: Summary) {
  const changes = [];
  for (const mode of ["cold", "warm"] as const) {
    assert.deepEqual(
      Object.keys(after[mode]).sort(),
      Object.keys(before[mode]).sort(),
      "Indicadores incompatibles",
    );
    for (const [metric, current] of Object.entries(after[mode])) {
      for (const statistic of ["median", "p95"] as const) {
        const previous = before[mode][metric][statistic];
        const value = current[statistic];
        if (value === null || previous === null) {
          assert.equal(value, previous, "Muestras incompatibles");
          continue;
        }
        if (value > previous)
          changes.push({ mode, metric, statistic, previous, value });
      }
    }
  }
  return changes;
}
