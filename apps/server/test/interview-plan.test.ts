import test from "node:test";
import assert from "node:assert/strict";
import type { Conversation, FamilyDocument, Library } from "@raices/shared";
import {
  suggestions,
  proposeAnswers,
  moveQuestion,
  questionForReview,
  validPrompt,
  type InterviewPlan,
} from "../../mobile/src/lib/interview-plan.ts";
import type { Question } from "../../mobile/src/lib/questions.ts";

const personId = "eva";
const question: Question = {
  id: "p",
  text: "¿Cómo era la plaza?",
  context: "Viaje",
  personId,
  status: "pending",
};
const memory: Conversation = {
  id: "c",
  title: "Jaén",
  duration: 20,
  status: "ready",
  createdAt: "",
  summary: "",
  error: null,
  claims: [
    {
      id: "claim",
      personId,
      conversationId: "c",
      statement: "Eva llegó en tren.",
      quote: "en tren",
      certainty: "confirmed",
      segmentId: "a",
    },
  ],
  events: [],
  bookmarks: [],
  segments: [
    {
      id: "a",
      start: 0,
      end: 3,
      speaker: "Voz",
      text: "Llegué en tren a la plaza.",
    },
    { id: "b", start: 3, end: 6, speaker: "Voz", text: "No lo recuerdo." },
    { id: "c", start: 6, end: 9, speaker: "Voz", text: "¿Y la casa?" },
  ],
};
const image: FamilyDocument = {
  id: "photo",
  title: "Carnaval",
  kind: "foto",
  fileName: "photo.jpg",
  mimeType: "image/jpeg",
  createdAt: "",
  status: "ready",
  summary: "",
  text: "",
  error: null,
  personIds: [personId],
  claims: [],
  relationships: [],
  events: [],
  media: {
    policy: "include",
    subjects: [personId],
    tags: [],
    revision: 1,
    canEdit: true,
  },
};
const data: Library = {
  people: [{ id: personId, name: "Eva", aliases: [], candidateIds: [] }],
  conversations: [memory],
  documents: [image],
};
const plan: InterviewPlan = {
  personId,
  items: [
    {
      topic: "Pendiente",
      questionId: question.id,
      original: question.text,
      text: question.text,
    },
    { topic: "Infancia", text: "¿Dónde estaba la casa?" },
  ],
};

test("prepara la historia de la persona y solo sus fotos incluidas y dudas activas", () => {
  const items = suggestions(data, personId, [
    question,
    { ...question, id: "x", status: "later", text: "Aplazada" },
    { ...question, id: "y", status: "answered", text: "Respondida" },
    { ...question, id: "z", personId: "otra", text: "Ajena" },
  ]);
  assert.deepEqual(
    items.map((i) => i.topic),
    ["Pregunta pendiente", "Fotografía", "Historia", "Infancia", "Familia"],
  );
  assert.ok(items[1].text.includes("Carnaval"));
  assert.ok(items[2].text.includes("en tren"));
  for (const media of [
    undefined,
    { ...image.media!, policy: "archive" as const },
    { ...image.media!, policy: "exclude" as const },
    { ...image.media!, subjects: ["otra"] },
  ]) {
    assert(
      !suggestions(
        { ...data, documents: [{ ...image, media }] },
        personId,
        [],
      ).some((i) => i.topic === "Fotografía"),
    );
  }
  assert.deepEqual(suggestions(data, "desconocida", [question]), []);
});
test("el guion se reordena sin editar la lista original y admite una entrevista libre", () => {
  assert.equal(moveQuestion(plan.items, 0, 1)[1].questionId, "p");
  assert.equal(plan.items[0].questionId, "p");
  assert.deepEqual(proposeAnswers(memory, { personId, items: [] }), []);
  assert(!validPrompt("    "));
  assert(!validPrompt("a".repeat(241)));
  assert(validPrompt(question.text));
});
test("solo sugiere fragmentos disponibles, sin preguntas ni respuestas evasivas", () => {
  assert.deepEqual(
    proposeAnswers(memory, plan).map((s) => s?.id),
    ["a", undefined],
  );
  assert.deepEqual(proposeAnswers({ ...memory, status: "queued" }, plan), []);
  assert.deepEqual(
    proposeAnswers(memory, { ...plan, durations: [3, 3] }).map((s) => s?.id),
    ["a", undefined],
  );
  const next = {
    ...memory,
    segments: [
      ...memory.segments,
      { id: "d", start: 3, end: 5, text: "Estaba al norte.", speaker: null },
    ],
  };
  assert.equal(
    proposeAnswers(next, { ...plan, durations: [3, 3] })[1]?.id,
    "d",
  );
  assert.equal(proposeAnswers(next, { ...plan, durations: [3] })[1], undefined);
});
test("una sugerencia no cierra, recrea ni reemplaza la pregunta original", () => {
  const rows = [question];
  const edited = {
    ...plan,
    items: [{ ...plan.items[0], text: "¿Qué recuerdas de la plaza?" }],
  };
  assert.equal(questionForReview(edited, 0, "c", rows), question);
  assert.equal(rows[0].status, "pending");
  assert.equal(questionForReview(plan, 0, "c", []), undefined);
  assert.equal(
    questionForReview(plan, 0, "c", [{ ...question, text: "Otra pregunta" }]),
    undefined,
  );
  assert.equal(questionForReview(plan, 1, "c", rows)?.personId, personId);
  assert.equal(rows.length, 1);
});
