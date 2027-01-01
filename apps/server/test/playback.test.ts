import test from "node:test";
import assert from "node:assert/strict";
import {
  playbackKey,
  resumeTime,
  transcriptIndex,
} from "../../mobile/src/lib/playback.ts";
import { privateKey } from "../../mobile/src/lib/vault-format.ts";

test("la escucha pertenece a una cuenta, recuerdo y pista privados", () => {
  const keys = [
    playbackKey("a", "b"),
    playbackKey("a", "b", 1),
    playbackKey("a", "b", 2),
    playbackKey("c", "b"),
    playbackKey("a", "c"),
    playbackKey("a/b", "c"),
    playbackKey("a", "b/c"),
  ];
  assert.equal(new Set(keys).size, keys.length);
  assert(keys.every(privateKey));
});
test("la reanudación acepta fracciones y descarta finales y marcas inválidas", () => {
  assert.equal(resumeTime("1.375", 2), 1.375);
  for (const value of [null, "", "NaN", "-1", "Infinity", "2", "20"])
    assert.equal(resumeTime(value, 2), 0);
});
test("el resaltado respeta silencios, límites, solapes y correcciones sin reordenar el texto", () => {
  const segment = (id: string, start: number, end: number) => ({
    id,
    start,
    end,
    speaker: null,
    text: "ahora",
    originalText: "antes",
  });
  const parts = [
    segment("b", 3, 4),
    segment("a", 1, 5),
    segment("c", 5, 6),
    segment("vacío", 7, 7),
  ];
  const active = transcriptIndex(parts);
  assert.deepEqual([0, 1, 2.9, 3, 4, 5, 6, 7].map(active), [
    undefined,
    "a",
    "a",
    "b",
    "a",
    "c",
    undefined,
    undefined,
  ]);
  assert.equal(parts[0].id, "b");
  assert.equal(transcriptIndex([])(0), undefined);
});
