import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readMarks,
  writeMarks,
  noteCountLimit,
  noteTextLimit,
} from "@raices/shared";
import { createRecordingNotes } from "../../mobile/src/lib/recording-notes.ts";

test("la primera letra fija el instante, incluso al guardar un borrador desde otra pantalla", () => {
  const pad = createRecordingNotes();
  pad.edit(" ", 0);
  pad.add();
  assert.equal(pad.forSave(), undefined);
  pad.edit("I", 1.25);
  pad.edit("Irene ", 4);
  pad.add();
  pad.edit("1940", 5);
  const original = pad.forSave();
  assert.deepEqual(original, [
    { at: 1.25, text: "Irene" },
    { at: 5, text: "1940" },
  ]);
  assert.deepEqual(pad.forSave(), original);
  pad.reset();
  assert.equal(pad.forSave(), undefined);
  assert.equal(original?.length, 2);
});

test("se distinguen dos notas en la misma pausa y se respetan los límites", () => {
  const pad = createRecordingNotes();
  pad.edit("Rosa", 7);
  pad.add();
  pad.edit("1920", 7);
  pad.add();
  pad.remove(pad.snapshot().notes[0]);
  assert.deepEqual(pad.forSave(), [{ at: 7, text: "1920" }]);
  for (let i = 0; i < noteCountLimit; i++) {
    pad.edit("a".repeat(noteTextLimit + 1), 8 + i);
    pad.add();
  }
  assert.equal(pad.forSave()?.length, noteCountLimit);
  assert.equal(pad.snapshot().notes.at(-1)?.text.length, noteTextLimit);
});

test("el servidor valida los textos y los tiempos y no crea marcas de voz", () => {
  const encoded = (text: string, at: number) =>
    writeMarks({ bookmarks: [], recordingNotes: [{ at, text }] });
  assert.deepEqual(readMarks(encoded("Feria", 3), 5), {
    bookmarks: [],
    assistantRanges: [],
    recordingNotes: [{ at: 3, text: "Feria" }],
  });
  for (const raw of [
    encoded("", 1),
    encoded("   ", 2),
    encoded("x".repeat(noteTextLimit + 1), 0),
    encoded("Ana", -1),
    encoded("Ana", 8),
    writeMarks({
      bookmarks: [],
      recordingNotes: Array(noteCountLimit + 1).fill({ at: 0, text: "a" }),
    }),
  ])
    assert.throws(() => readMarks(raw, 5));
});
