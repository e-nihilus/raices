import type { Person } from "@raices/shared";

// The pilot accepts only fixed test cases. It cannot record, upload or process a person's voice.
export const speakers: Person[] = [
  { id: "a", name: "Nora Sol", aliases: ["Nori"], candidateIds: [] },
  { id: "b", name: "Nora Serra", aliases: [], candidateIds: [] },
  { id: "c", name: "Joel Mar", aliases: [], candidateIds: [] },
];
export const assignments = [
  {
    clue: "«Soy Joel Mar». Está entre los participantes.",
    expected: "c",
    preferred: ["a", "c"],
  },
  {
    clue: "«Soy Nori». Busca el apodo entre las fichas.",
    expected: "a",
    preferred: [],
  },
  {
    clue: "«Soy Nora». No hay apellido ni más datos.",
    expected: null,
    preferred: ["a", "b"],
  },
];
export type ManualAnswer = { choice: string | null; help: boolean; ms: number };
export function manualScore(rows: ManualAnswer[]) {
  if (rows.length !== assignments.length)
    throw Error("Completa la prueba manual.");
  const wrong = rows.filter(
    (r, i) => r.choice !== assignments[i].expected,
  ).length;
  const help = rows.filter((r) => r.help).length;
  return {
    wrong,
    help,
    seconds: Math.round(rows.reduce((sum, r) => sum + r.ms, 0) / 1000),
    barrier: !!(wrong || help),
  };
}

export type Signal = "A" | "B";
type Vote = "confirmed" | "rejected" | "pending" | "abstained";
type Match = { choice: Signal | null; vote: Vote };
const frequencies = [300, 500, 700, 900];
const probes = [
  { mix: [1, 0.08, 0, 0], truth: "A" },
  { mix: [0.02, 1, 0, 0], truth: "B" },
  { mix: [0, 0, 1, 0], truth: null },
  { mix: [1, 1, 0, 0], truth: null },
  { mix: [1, 0.04, 0, 0], truth: null },
] as const;
export const probeCount = probes.length;
// Short artificial tones, not speech embeddings. Session two varies amplitude and phase.
function generate(mix: readonly number[], phase: number) {
  return Float32Array.from(
    { length: 800 },
    (_, n) =>
      mix.reduce(
        (v, weight, k) =>
          v +
          weight * Math.sin((2 * Math.PI * frequencies[k] * n) / 8000 + phase),
        0,
      ) / 3,
  );
}
function spectrum(samples: Float32Array) {
  const bands = Float32Array.from(frequencies, (hz) => {
    let x = 0,
      y = 0;
    for (let i = 0; i < samples.length; i++) {
      const angle = (2 * Math.PI * hz * i) / 8000;
      x += samples[i] * Math.sin(angle);
      y += samples[i] * Math.cos(angle);
    }
    return Math.hypot(x, y);
  });
  const norm = Math.hypot(...bands) || 1;
  return bands.map((v) => v / norm);
}
type Sample = { wave: Float32Array; vector: Float32Array };
function wipe(sample: Sample) {
  sample.wave.fill(0);
  sample.vector.fill(0);
}
export function voicePilot() {
  const vault = new Map<Signal, Sample>();
  let matches: Match[] = [];
  let assessed = false;
  function revoke(id: Signal) {
    const sample = vault.get(id);
    if (sample) wipe(sample);
    vault.delete(id);
    matches = [];
  }
  return {
    assess(answers: ManualAnswer[]) {
      const result = manualScore(answers);
      assessed = true;
      return result;
    },
    enroll(id: Signal, consent: boolean) {
      if (!assessed || !consent || !["A", "B"].includes(id))
        throw Error("Falta evaluación o permiso.");
      revoke(id);
      const wave = generate(id === "A" ? [1, 0, 0, 0] : [0, 1, 0, 0], 0);
      vault.set(id, { wave, vector: spectrum(wave) });
    },
    compare() {
      if (!vault.size) throw Error("No hay señales autorizadas.");
      matches = probes.map((test, i) => {
        const wave = generate(test.mix, 0.3 + i);
        const vector = spectrum(wave);
        const scores = [...vault]
          .map(([id, s]) => ({
            id,
            value: vector.reduce((sum, x, k) => sum + x * s.vector[k], 0),
          }))
          .sort((a, b) => b.value - a.value);
        wipe({ wave, vector });
        const choice =
          scores[0].value >= 0.95 &&
          scores[0].value - (scores[1]?.value ?? 0) >= 0.12
            ? scores[0].id
            : null;
        return { choice, vote: choice ? "pending" : "abstained" };
      });
    },
    review(index: number, confirm: boolean) {
      const m = matches[index];
      if (!m?.choice || !vault.has(m.choice))
        throw Error("La propuesta no está disponible.");
      m.vote = confirm ? "confirmed" : "rejected";
    },
    revoke,
    clear() {
      revoke("A");
      revoke("B");
      assessed = false;
    },
    snapshot() {
      return {
        enrolled: [...vault.keys()],
        samples: vault.size,
        vectors: [...vault.values()].filter((s) => s.vector.length > 0).length,
        matches: matches.map((m, i) => ({ ...m, truth: probes[i].truth })),
        abstentions: matches.filter((m) => !m.choice).length,
        pending: matches.filter((m) => m.vote === "pending").length,
        errors: matches.filter(
          (m, i) => m.choice && m.choice !== probes[i].truth,
        ).length,
        confirmedErrors: matches.filter(
          (m, i) => m.vote === "confirmed" && m.choice !== probes[i].truth,
        ).length,
        confirmed: matches.filter((m) => m.vote === "confirmed").length,
      };
    },
  };
}
