import { test } from "node:test";
import assert from "node:assert/strict";
import {
  markCommand,
  recordingPilot,
  updateMarks,
} from "../../mobile/src/lib/recording-actions.ts";
import { wakePhrase } from "../../mobile/src/lib/wake-phrase.ts";

test("Solo las órdenes de marca completas producen acciones", () => {
  assert.equal(
    markCommand(wakePhrase + ", marca este momento, por favor."),
    "mark",
  );
  assert.equal(markCommand("Oye, Origins, recuerda este momento."), "mark");
  assert.equal(markCommand("¡Deshaz la última marca!"), "undo");
  for (const phrase of [
    "No marques este momento",
    "Me dijo marca este momento",
    "deshaz",
    "borra el recuerdo",
    "marca este momento y termina",
  ]) {
    assert.equal(markCommand(phrase), undefined);
  }
});
test("Las marcas evitan duplicados, conservan el instante y protegen la marca manual", () => {
  const manual = updateMarks([], "mark", 12, false).marks;
  assert.equal(updateMarks(manual, "mark", 10.1, true).marks, manual);
  const both = updateMarks(manual, "mark", 8.5, true).marks;
  assert.deepEqual(
    both.map((m) => m.at),
    [8.5, 12],
  );
  assert.equal(updateMarks(both, "undo", 20, true).marks, both);
  const voice = updateMarks(both, "undo", 20, false).marks;
  assert.equal(updateMarks(voice, "undo", 6, true).marks, voice);
  assert.deepEqual(updateMarks(voice, "undo", 20, true).marks, []);
  assert.equal(updateMarks(manual, "mark", NaN, true).marks, manual);
  const full = Array.from({ length: 100 }, (_, i) => ({
    at: i * 10,
    voice: true,
  }));
  assert.equal(updateMarks(full, "mark", 4000, true).marks, full);
});
test("Quitar una marca concreta conserva las demás aunque llegue una marca de voz atrasada", () => {
  const manual = updateMarks([], "mark", 12.25, false).marks;
  const next = updateMarks(manual, "mark", 18, false).marks;
  const mixed = updateMarks(next, "mark", 8.5, true).marks;
  assert.equal(updateMarks(mixed, "remove", 12.25, true).marks, mixed);
  const removed = updateMarks(mixed, "remove", 12.25, false);
  assert.deepEqual(removed.marks, [
    { at: 8.5, voice: true },
    { at: 18, voice: false },
  ]);
  assert.match(removed.message, /00:12/);
  assert.equal(
    updateMarks(removed.marks, "remove", 12.25, false).marks,
    removed.marks,
  );
  assert.equal(
    updateMarks(removed.marks, "undo", 20, true).marks,
    removed.marks,
  );
});

test("El piloto limita capacidades por plataforma, cuenta y grupo estable", () => {
  const config = "web=wake:50,ios=button,android=text";
  assert.equal(recordingPilot(config, "web", "d", false).wake, true);
  assert.equal(recordingPilot(config, "web", "Z", false).text, false);
  assert.deepEqual(recordingPilot(config, "ios", "Z", false), {
    text: true,
    voice: true,
    wake: false,
  });
  assert.equal(recordingPilot(config, "android", "Z", false).voice, false);
  assert.equal(recordingPilot(config, "web", null, true).text, false);
  for (const rule of ["web=off", "ios=wake", "web=wake:101", "web=wake:0"]) {
    assert.equal(recordingPilot(rule, "web", "d", true).text, false);
  }
  assert.equal(recordingPilot(undefined, "ios", "d", false).voice, false);
  assert.equal(recordingPilot(undefined, "ios", "d", true).wake, true);
});
