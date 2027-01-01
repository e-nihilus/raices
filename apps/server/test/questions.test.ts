import test from "node:test";
import assert from "node:assert/strict";
import type { Conversation } from "@raices/shared";
import {
  findTestimonies,
  readQuestions,
  saveQuestion,
  testimony,
  type Question,
} from "../../mobile/src/lib/questions.ts";

const source = { memory: "m", segment: "s" };
const question: Question = {
  id: "q",
  text: "¿Eran la misma persona?",
  context: "Fotografía de la boda",
  personId: "antonio",
  candidateId: "antonito",
  source,
  status: "pending",
};
const memory: Conversation = {
  id: "m",
  title: "La boda",
  duration: 20,
  status: "ready",
  createdAt: "",
  summary: "",
  error: null,
  claims: [],
  events: [],
  bookmarks: [],
  segments: [
    { id: "s", start: 2, end: 6, speaker: null, text: "Antoñito era mi tío." },
    { id: "t", start: 9, end: 12, speaker: null, text: "Eran dos hermanos." },
  ],
};
test("editar, aplazar, responder y reabrir conserva las dos fichas, el contexto y testimonios independientes tras reiniciar", () => {
  let rows = saveQuestion([], question);
  rows = saveQuestion(rows, {
    ...question,
    text: "¿Quién era Antoñito?",
    status: "later",
  });
  assert.equal(rows.length, 1);
  assert.equal(readQuestions(JSON.stringify(rows))[0].status, "later");
  const answered: Question = {
    ...rows[0],
    status: "answered",
    answer: { text: "Eran hermanos", source: { memory: "m", segment: "t" } },
  };
  rows = readQuestions(JSON.stringify(saveQuestion(rows, answered)));
  const reopened = saveQuestion(rows, { ...rows[0], status: "pending" })[0];
  assert.deepEqual(reopened, { ...answered, status: "pending" });
  assert.equal(reopened.context, question.context);
  const map = new Map([[memory.id, memory]]);
  assert.equal(testimony(map, reopened.source!)?.segment.start, 2);
  assert.equal(testimony(map, reopened.answer!.source)?.segment.start, 9);
  assert.equal(testimony(new Map(), source), undefined);
  assert.equal(testimony(map, { ...source, segment: "otro" }), undefined);
});
test("la búsqueda limita resultados, ignora tildes y excluye demos y recuerdos en proceso", () => {
  const items = [
    { ...memory, demo: true },
    { ...memory, status: "queued" as const },
    memory,
  ];
  assert.deepEqual(
    findTestimonies(items, "antonito", 5).map((m) => m.segment.id),
    ["s"],
  );
  assert.equal(findTestimonies(items, "boda", 1).length, 1);
  assert.equal(findTestimonies(items, "ausente", 5).length, 0);
});
test("rechaza copias inválidas y respuestas sin fragmento sin perder el contenido anterior", () => {
  assert.deepEqual(readQuestions(null), []);
  for (const raw of ["", "{}", "[null]", JSON.stringify([question, question])])
    assert.throws(() => readQuestions(raw));
  const rows = [question];
  for (const invalid of [
    { status: "answered" as const },
    { text: "   " },
    { candidateId: "antonio" },
    { answer: { text: "Sí", source: { memory: "m", segment: "" } } },
  ]) {
    assert.throws(() => saveQuestion(rows, { ...question, ...invalid }));
  }
  assert.deepEqual(rows, [question]);
});
test("la misma consulta sobre una pareja invertida no se duplica y se permiten otras preguntas", () => {
  const swapped = {
    ...question,
    id: "q2",
    personId: "antonito",
    candidateId: "antonio",
  };
  assert.throws(() => saveQuestion([question], swapped), /ya está guardada/);
  assert.equal(
    saveQuestion([question], { ...swapped, text: "¿Dónde vivían?" }).length,
    2,
  );
  assert.equal(
    saveQuestion([question], { ...swapped, candidateId: undefined }).length,
    2,
  );
});
