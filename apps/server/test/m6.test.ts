import { test } from "node:test";
import assert from "node:assert/strict";
import {
  investigate,
  reviewFinding,
  researchScore,
  restoreTrial,
  spent,
  fonds,
  type Decision,
} from "../../mobile/src/lib/history-pilot.ts";
import {
  assignments,
  voicePilot,
  manualScore,
} from "../../mobile/src/lib/voice-pilot.ts";

const time = "2026-12-20T12:00:00Z";
test("M6 · fondo cerrado, límites por ficha y recuperación sin duplicar registros", () => {
  assert.throws(() => investigate("luz", 7, false, time));
  assert.throws(() => investigate("real" as never, 7, true, time));
  assert.throws(() => investigate("luz", 700 as never, true, time));
  const first = investigate("luz", 4, true, time);
  assert.equal(first.stop, "budget");
  assert.equal(spent(first), 2);
  assert.equal(first.queries.length, 1);
  const second = investigate("teo", 7, true, time);
  assert.equal(second.stop, "count");
  assert.equal(spent(second), 7);
  assert.equal(second.queries.length, 3);
  assert.equal(new Set(second.findings.map((f) => f.ref)).size, 4);
  assert.ok(
    second.findings.every(
      (f) => f.fonds === fonds && f.date && f.excerpt && f.consulted === time,
    ),
  );
  assert.throws(() => restoreTrial(JSON.stringify(first), "teo"));
  assert.throws(() =>
    reviewFinding(first, second.findings[0].ref, "useful", time),
  );
  const forged = structuredClone(second);
  forged.queries[0].price = 0;
  forged.findings[0].name = "Manipulado";
  assert.deepEqual(restoreTrial(JSON.stringify(forged), "teo"), second);
});
test("M6 · contraste de candidatos con referencia ficticia separada y reversión de la decisión", () => {
  const reference: Record<string, Decision> = {
    "P-11 · f. 7": "useful",
    "P-11 · f. 19": "false",
    "O-02 · f. 14": "useful",
    "D-09 · p. 8": "false",
    "P-14 · f. 2": "useful",
    "P-14 · f. 8": "false",
    "O-12 · f. 3": "uncertain",
    "D-08 · p. 2": "false",
  };
  for (const id of ["luz", "teo"] as const) {
    const start = investigate(id, 7, true, time);
    assert.equal(researchScore(start).pending, 4);
    let trial = start;
    for (const f of start.findings)
      trial = reviewFinding(trial, f.ref, reference[f.ref], time);
    assert.deepEqual(researchScore(trial), {
      total: 3,
      useful: id === "luz" ? 2 : 1,
      falsePositives: 1,
      missed: 0,
      uncertain: id === "luz" ? 0 : 1,
      pending: 0,
    });
    assert.deepEqual(restoreTrial(JSON.stringify(trial), id), trial);
    assert.equal(
      researchScore(reviewFinding(trial, trial.findings[0].ref, "false", time))
        .falsePositives,
      2,
    );
    assert.equal(researchScore(start).pending, 4);
  }
});
const answers = assignments.map((task) => ({
  choice: task.expected,
  ms: 2000,
  help: false,
}));
test("M6 · evaluación manual previa, ayudas y consentimiento independiente", () => {
  const engine = voicePilot();
  assert.throws(() => engine.enroll("A", true));
  assert.throws(() => engine.assess(answers.slice(0, 2)));
  assert.deepEqual(engine.assess(answers), {
    wrong: 0,
    help: 0,
    seconds: 6,
    barrier: false,
  });
  assert.ok(
    manualScore([...answers.slice(0, 2), { choice: "a", help: true, ms: 3000 }])
      .barrier,
  );
  assert.throws(() => engine.enroll("A", false));
  assert.throws(() => engine.compare());
  engine.enroll("A", true);
  engine.compare();
  assert.equal(engine.snapshot().matches[1].choice, null);
});
test("M6 · coincidencias sintéticas, abstención y revocación sin propuestas residuales", () => {
  const engine = voicePilot();
  engine.assess(answers);
  engine.enroll("A", true);
  engine.enroll("B", true);
  engine.compare();
  const first = engine.snapshot();
  assert.equal(first.pending, 3);
  assert.equal(first.confirmed, 0);
  assert.equal(first.abstentions, 2);
  assert.equal(first.errors, 1);
  assert.throws(() => engine.review(2, true));
  engine.review(0, true);
  engine.review(1, true);
  engine.review(4, true);
  assert.equal(engine.snapshot().confirmedErrors, 1);
  engine.review(4, false);
  assert.equal(engine.snapshot().confirmedErrors, 0);
  assert.equal(engine.snapshot().confirmed, 2);
  engine.revoke("A");
  assert.deepEqual(engine.snapshot().enrolled, ["B"]);
  assert.equal(engine.snapshot().vectors, 1);
  assert.equal(engine.snapshot().matches.length, 0);
  assert.throws(() => engine.review(0, true));
  engine.compare();
  assert.ok(engine.snapshot().matches.every((m) => m.choice !== "A"));
  engine.revoke("B");
  assert.equal(engine.snapshot().samples, 0);
  assert.equal(engine.snapshot().vectors, 0);
  assert.throws(() => engine.compare());
  engine.clear();
  assert.deepEqual(engine.snapshot(), voicePilot().snapshot());
  assert.throws(() => engine.enroll("A", true));
});
