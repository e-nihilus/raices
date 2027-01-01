import test from "node:test";
import assert from "node:assert/strict";
import type { Conversation, Segment } from "@raices/shared";
import {
  chapterKey,
  chapters,
  moments,
  readTitles,
} from "../../mobile/src/lib/chapters.ts";

function fragment(start: number, text: string, end = start + 4): Segment {
  return { id: String(start), start, end, text, speaker: null };
}
function memory(): Conversation {
  return {
    id: "m",
    title: "Una vida",
    duration: 95,
    status: "ready",
    summary: "",
    bookmarks: [],
    createdAt: "",
    error: null,
    events: [],
    claims: [],
    segments: [
      fragment(70, "Nos mudamos a Alicante."),
      fragment(2, "De niño jugaba en el campo."),
      fragment(23, "Fui a la escuela del barrio."),
      fragment(27, "En la escuela aprendí a leer."),
      fragment(48, "Mi primer trabajo fue en una fábrica."),
    ],
  };
}
test("clasifica cambios de tema y conserva el orden, la duración y el texto de la fuente", () => {
  const c = memory(),
    before = structuredClone(c);
  const rows = chapters(c);
  assert.deepEqual(
    rows.map((r) => [r.start, r.end, r.topic]),
    [
      [2, 23, "Infancia"],
      [23, 48, "Estudios"],
      [48, 70, "Trabajo"],
      [70, 95, "Viajes y mudanzas"],
    ],
  );
  assert.ok(
    rows.every(
      (r) =>
        !r.marked && !r.highlight && c.segments.some((s) => s.text === r.title),
    ),
  );
  assert.deepEqual(c, before);
});
test("prioriza las marcas manuales, respeta las anclas de voz y descarta saltos fuera del audio", () => {
  const c = memory();
  c.bookmarks = [4, 96];
  c.highlights = [
    { start: 2, title: "jugaba en el campo", marked: false },
    { start: 2, title: "De niño jugaba", marked: true },
    { start: 48, title: "primer trabajo", marked: false },
    { start: 95, title: "Fin", marked: true },
  ];
  const rows = chapters(c);
  assert.deepEqual(
    rows.filter((r) => r.highlight).map((r) => [r.start, r.marked]),
    [
      [2, true],
      [48, false],
    ],
  );
  assert.equal(rows[0].title, "De niño jugaba");
  assert.equal(!!rows.find((r) => r.start === 4), false);
  c.highlights = undefined;
  c.bookmarks = [NaN, -1, 0, 0, 94.5, 95, 101, Infinity];
  assert.deepEqual(
    moments(c).map((m) => m.start),
    [0, 94.5],
  );
  assert.ok(
    chapters(c).every(
      (r) => r.start >= 0 && r.start < r.end && r.end <= c.duration,
    ),
  );
  for (const duration of [0, -5, Infinity, NaN])
    assert.deepEqual(chapters({ ...c, duration }), []);
});
test("no usa preguntas, respuestas, voces mezcladas ni títulos automáticos sin respaldo", () => {
  const c = memory();
  c.assistantRanges = [
    { kind: "question", start: 25, end: 26 },
    { kind: "answer", start: 27, end: 32 },
  ];
  c.segments.push({
    ...fragment(60, "Intervención del sistema"),
    speaker: "Asistente",
  });
  c.bookmarks = [25, 29, 60];
  c.highlights = [
    { start: 23, title: "Fui a la escuela", marked: false },
    { start: 48, title: "Título inventado", marked: false },
  ];
  const rows = chapters(c);
  assert.deepEqual(
    rows.map((r) => [r.start, r.end]),
    [
      [2, 25],
      [48, 60],
      [70, 95],
    ],
  );
  assert.ok(rows.every((r) => !r.title.includes("inventado")));
  assert.deepEqual(
    chapters({
      ...c,
      segments: c.segments.filter((s) => [23, 27, 60].includes(s.start)),
    }),
    [],
  );
});
test("las pausas largas separan temas y los recuerdos sin transcripción conservan sus marcas", () => {
  const c = memory();
  c.segments = [
    fragment(0, "La plaza del pueblo."),
    fragment(45, "La plaza estaba vacía."),
  ];
  assert.deepEqual(
    chapters(c).map((r) => r.start),
    [0, 45],
  );
  c.status = "local";
  c.bookmarks = [7, 32];
  assert.deepEqual(
    chapters(c).map((r) => [r.title, r.start, r.end]),
    [
      ["Momento marcado", 7, 32],
      ["Momento marcado", 32, 95],
    ],
  );
});
test("un título corregido no pasa a otra versión del capítulo ni a otro instante", () => {
  const [row] = chapters(memory());
  const titles = readTitles(JSON.stringify({ [row.key]: "Mis veranos" }));
  assert.equal(titles[chapterKey(row)], "Mis veranos");
  assert.equal(titles[chapterKey({ ...row, start: 20 })], undefined);
  assert.equal(titles[chapterKey({ ...row, title: "Otro tema" })], undefined);
  for (const raw of [
    "null",
    "[]",
    '{"a":""}',
    JSON.stringify({ a: "x".repeat(91) }),
  ])
    assert.throws(() => readTitles(raw));
});

test("la duración del reproductor descarta marcas tardías aunque el servidor las anclara a una frase anterior", () => {
  const c = memory();
  c.duration = 90.04;
  c.bookmarks = [90, 98];
  c.highlights = [
    { start: 70, markedAt: 90, marked: true, title: "Nos mudamos a Alicante." },
  ];
  assert.deepEqual(moments(c), []);
  assert.equal(chapters(c).find((row) => row.start === 70)?.marked, false);
});
