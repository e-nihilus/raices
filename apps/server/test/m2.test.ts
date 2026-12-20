import { test } from "node:test";
import assert from "node:assert/strict";
import type { Library } from "@raices/shared";
import {
  answerQuestions,
  answerArchive,
} from "../../mobile/src/lib/archive-answer.ts";
import { timeline, displayDate } from "../../mobile/src/lib/timeline.ts";
import {
  questionPool,
  nextPrompt,
} from "../../mobile/src/lib/daily-question.ts";

function library(...lines: string[]): Library {
  return {
    people: [{ id: "eva", name: "Eva Pérez", aliases: [] }],
    relationships: [],
    documents: [],
    conversations: [
      {
        id: "audio",
        title: "Entrevista",
        status: "ready",
        segments: lines.map((text, i) => ({
          id: "s" + i,
          text,
          start: i * 5,
          end: i * 5 + 5,
          speaker: null,
        })),
        claims: lines.map((quote, i) => ({
          id: "c" + i,
          quote,
          segmentId: "s" + i,
          certainty: "confirmed",
        })),
        events: lines.map((description, i) => ({
          id: "e" + i,
          description,
          type: "nacimiento",
          personIds: ["eva"],
          claimIds: ["c" + i],
          year: 1947,
          place: null,
          certainty: "confirmed",
        })),
      },
    ],
  } as unknown as Library;
}
test("M2 · comparar respuestas con cita literal y fragmento correcto", () => {
  const lines = [
    "Eva Pérez nació en Jaén en 1947.",
    "Eva Pérez se casó en Sevilla en 1969.",
    "Eva Pérez falleció en Madrid en 2010.",
    "Eva Pérez cambió de residencia en 1980.",
    "Eva Pérez estudió en Granada.",
    "Eva Pérez trabajó en Bilbao.",
  ];
  const data = library(...lines);
  const cases: [string, number][] = [
    ["¿Dónde nació Eva Pérez?", 0],
    ["¿Cuándo se casó Eva Pérez?", 1],
    ["¿Dónde falleció Eva Pérez?", 2],
    ["¿Dónde estudió Eva Pérez?", 4],
    ["¿Dónde trabajó Eva Pérez?", 5],
    ["¿Cuál fue el año de nacimiento de Eva Pérez?", 0],
    ["¿Dónde vino al mundo Eva Pérez?", 0],
    ["¿En qué año contrajo matrimonio Eva Pérez?", 1],
    ["Lugar de boda de Eva Pérez", 1],
    ["¿Cuál fue la fecha de defunción de Eva Pérez?", 2],
    ["¿Dónde murió Eva Pérez?", 2],
    ["¿Cuándo se mudó Eva Pérez?", 3],
  ];
  let before = 0,
    after = 0;
  for (const [question, i] of cases) {
    const correct = (a: ReturnType<typeof answerArchive>) =>
      a.text.includes(lines[i].slice(0, -1)) &&
      a.sources.length === 1 &&
      a.sources[0].quote === lines[i] &&
      a.sources[0].id === "audio" &&
      a.sources[0].segment === "s" + i;
    const old = correct(answerArchive(data, question, undefined, "exact")),
      current = correct(answerQuestions(data, question)[0]);
    before += Number(old);
    after += Number(current);
    if (old) assert.ok(current, question);
  }
  console.log("M2 · respuestas con cita", before, after, cases.length);
  assert.ok(after > before);
  assert.equal(after, cases.length);
});
test("M2 · sin respaldo, negación, duda, corrección y homónimos", () => {
  const ask = (data: Library) =>
    answerQuestions(data, "Lugar de nacimiento de Eva Pérez")[0];
  for (const line of [
    "Eva Pérez no vino al mundo en Jaén.",
    "¿Eva Pérez nació en Jaén?",
    "Eva Pérez se casó en Madrid.",
    "Quizá Eva Pérez nació en Jaén.",
    "Eva Pérez nació en 1947.",
  ]) {
    assert.match(ask(library(line)).text, /No hay evidencia/);
  }
  const data = library("Eva Pérez vino al mundo en Jaén.");
  assert.match(ask(data).text, /vino al mundo en Jaén/);
  data.conversations[0].segments[0].originalText = "Eva Pérez nació en Madrid.";
  assert.match(ask(data).text, /No hay evidencia/);
  data.people.push({ ...data.people[0], id: "otra" });
  assert.equal(ask(data).choices?.length, 2);
});
test("M2 · temas, coincidencia literal, permisos, corrección y retirada", () => {
  const query = (data: Library) =>
    answerQuestions(data, "Recuerdos del colegio de Eva")[0].sources.map(
      (s) => s.quote,
    );
  const data = library(
    "Eva iba a la escuela.",
    "Eva iba al colegio.",
    "Ana iba al colegio.",
  );
  assert.deepEqual(query(data), [
    "Eva iba al colegio.",
    "Eva iba a la escuela.",
  ]);
  assert.deepEqual(query(library("Eva en su empleo.")), []);
  const [s] = data.conversations[0].segments;
  s.originalText = s.text;
  s.text = "Eva en su trabajo.";
  const corrected = answerQuestions(data, "Historias del empleo de Eva")[0]
    .sources;
  assert.equal(corrected[0].correctedQuote, s.text);
  assert.equal(corrected[0].quote, s.originalText);
  assert.equal(corrected[0].segment, s.id);
  assert.deepEqual(query(data), ["Eva iba al colegio."]);
  data.conversations[0].segments.splice(1, 1);
  assert.deepEqual(query(data), []);
  assert.deepEqual(query({ ...data, conversations: [] }), []);
});
test("M2 · fechas, fuentes, versiones y filtro por identificador", () => {
  const data = library(
    "12 de mayo de 1947",
    "1946",
    "Sin dato",
    "1947-03-03",
    "31/02/1947",
    "12 de mayo de 1947",
    "Texto sin cita",
  );
  const c = data.conversations[0];
  c.events[1].certainty = "approximate";
  c.events[1].year = 1946;
  c.events[2].year = null;
  c.events[5].personIds = ["otra"];
  c.claims[6].quote = "inexistente";
  const entries = timeline(data, "eva");
  assert.deepEqual(entries.map(displayDate), [
    "Hacia 1946",
    "3 de marzo de 1947",
    "12 de mayo de 1947",
    "1947",
    "Sin fecha",
  ]);
  assert.ok(entries[1].alternatives.includes("12 de mayo de 1947"));
  assert.equal(entries[1].citations[0].segment, "s3");
  assert.equal(timeline(data).length, 6);
  assert.equal(timeline(data, "desconocido").length, 0);
  c.claims[1].certainty = "contradictory";
  assert.equal(timeline(data)[0].conflict, true);
  assert.equal(displayDate(timeline(data)[0]), "Hacia 1946");
});
test("M2 · documentos con cita localizable y revisión pendiente", () => {
  const data = library();
  const text = "Eva Pérez nació en Jaén en 1947.";
  const c = library(text).conversations[0];
  data.documents = [
    {
      id: "doc",
      status: "ready",
      text,
      claims: c.claims,
      events: c.events,
      relationships: [],
      people: [],
      title: "Acta",
    },
  ] as unknown as NonNullable<Library["documents"]>;
  const ask = () =>
    answerQuestions(data, "Lugar de nacimiento de Eva Pérez")[0];
  assert.equal(ask().sources[0].citation, "c0");
  assert.equal(timeline(data)[0].citations[0].id, "c0");
  data.documents[0].claims[0].certainty = "pending";
  assert.match(ask().text, /No hay evidencia/);
  data.documents = [];
  assert.deepEqual(ask().sources, []);
  assert.deepEqual(timeline(data), []);
});
test("M2 · omitir por identificador no altera datos y completar retira la pregunta", () => {
  const data = library("Fin de curso");
  const event = data.conversations[0].events[0];
  event.year = null;
  const copy = structuredClone(data);
  const pool = questionPool(data, 0);
  assert.equal(pool.length, 2);
  assert.equal(nextPrompt(questionPool(data, 2), [pool[0].id])?.id, pool[1].id);
  assert.equal(
    nextPrompt(
      pool,
      pool.map((p) => p.id),
    ),
    undefined,
  );
  assert.deepEqual(data, copy);
  event.year = 1960;
  assert.equal(questionPool(data, 0)[0].id, pool[1].id);
});

test("M2 · recuperación temática con cita, comparación sobre el mismo archivo", () => {
  const data = library(
    "Mi primera escuela estaba cerca del río.",
    "Conseguí empleo en Soria.",
    "Recuerdo la niñez en Vigo.",
    "La boda fue en León.",
  );
  const queries = [
    "Recuerdos del colegio",
    "Historias del trabajo",
    "¿Qué se cuenta de la infancia?",
    "¿Qué sabemos del matrimonio?",
  ];
  const score = (mode: "exact" | "hybrid") =>
    queries.filter((q, i) => {
      const found = answerArchive(data, q, undefined, mode).sources;
      return (
        found.length === 1 &&
        found[0].segment === "s" + i &&
        found[0].quote === data.conversations[0].segments[i].text
      );
    }).length;
  assert.equal(score("exact"), 0);
  assert.equal(score("hybrid"), 4);
});
