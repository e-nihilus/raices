import assert from "node:assert/strict";
import test from "node:test";
import type { Conversation, Person } from "@raices/shared";
import {
  saveReceipt,
  savedResults,
} from "../../mobile/src/lib/saved-memory.ts";

const base: Conversation = {
  id: "c",
  title: "La mudanza",
  createdAt: "2026-01-01",
  duration: 23,
  status: "ready",
  summary: "",
  error: null,
  segments: [],
  claims: [],
  events: [],
  bookmarks: [],
};
const eva: Person = { id: "p", name: "Eva", aliases: [], candidateIds: [] };
const people = new Map([[eva.id, eva]]);

test("el aviso de salida depende de la copia verificada y de la subida de ese recuerdo", () => {
  const local: Conversation = { ...base, status: "local", audioUri: "idb:c" };
  assert(saveReceipt(local, false, false).missing);
  assert(saveReceipt({ ...local, audioUri: undefined }, false).missing);
  assert.match(saveReceipt(local, true).detail, /Espera/);
  assert.match(saveReceipt(local, false).detail, /Ya puedes salir/);
  assert.doesNotMatch(
    saveReceipt({ ...base, audioAvailable: false }, false).title,
    /Audio guardado/,
  );
  assert.match(
    saveReceipt({ ...base, status: "failed" }, false).detail,
    /fallo/,
  );
});

test("sin resultados no se inventan personas, dudas, momentos ni preguntas", () => {
  const empty = savedResults(
    {
      ...base,
      participantIds: ["p"],
      recordingNotes: [{ at: 4, text: "Eva" }],
    },
    people,
  );
  assert.deepEqual(empty, {
    people: [],
    questions: [],
    doubts: [],
    moments: [],
  });
});

test("solo se proponen preguntas de esta conversación y se conservan las marcas sin audio", () => {
  const memory: Conversation = {
    ...base,
    audioAvailable: false,
    bookmarks: [8],
    events: [
      {
        id: "e",
        conversationId: "c",
        description: "Llegada a Jaén",
        type: "move",
        place: "Jaén",
        year: null,
        certainty: "pending",
        claimIds: [],
        personIds: ["p", "p"],
      },
    ],
  };
  const results = savedResults(memory, people);
  assert.deepEqual(results.people, [eva]);
  assert.deepEqual(results.moments, [{ start: 8, title: "Momento marcado" }]);
  assert.match(results.questions[0], /¿En qué año ocurrió/);
  assert.deepEqual(results.doubts, ["Por confirmar · Llegada a Jaén"]);
});

test("las identidades dudosas y las versiones contradictorias no se presentan como hechos", () => {
  const memory: Conversation = {
    ...base,
    pendingPeople: [{ ...eva, id: "x", name: "Lola" }],
    claims: [
      {
        id: "cl",
        conversationId: "c",
        personId: "x",
        segmentId: "s",
        quote: "viaje",
        statement: "Viaje en junio",
        certainty: "contradictory",
      },
    ],
    events: [
      {
        id: "e",
        conversationId: "c",
        description: "Viaje",
        type: "trip",
        place: null,
        year: null,
        certainty: "contradictory",
        claimIds: ["cl"],
        personIds: ["x"],
      },
    ],
  };
  const results = savedResults(memory, people);
  assert.deepEqual(results.people, []);
  assert(results.doubts.some((text) => text.includes("Versiones diferentes")));
  assert.match(results.questions.join(" "), /Lola/);
  assert.doesNotMatch(results.questions.join(" "), /año|Dónde/);
});
