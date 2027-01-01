import test from "node:test";
import assert from "node:assert/strict";
import type {
  Library,
  Conversation,
  FamilyDocument,
  Person,
  Claim,
  Relationship,
} from "@raices/shared";
import { reviewInbox, reviewScope } from "../../mobile/src/lib/review-inbox.ts";

const person = (id: string, ...candidateIds: string[]): Person => ({
  id,
  name: id,
  aliases: [],
  candidateIds,
});
const claim: Claim = {
  id: "a",
  personId: "ana",
  conversationId: "c",
  statement: "Ana nació en 1930",
  quote: "1930",
  segmentId: "s",
  certainty: "pending",
};
const link: Relationship = {
  id: "link",
  claimId: "a",
  type: "madre",
  fromId: "ana",
  toId: "eva",
};
const segment = { id: "s", text: "1930", start: 0, end: 3, speaker: "Voz 1" };
const memory: Conversation = {
  id: "c",
  title: "Entrevista",
  duration: 3,
  status: "ready",
  createdAt: "",
  summary: "",
  error: null,
  segments: [],
  claims: [claim],
  events: [],
  bookmarks: [],
};
const doc: FamilyDocument = {
  error: null,
  id: "c",
  title: "Registro",
  kind: "other",
  fileName: "a",
  mimeType: "text/plain",
  status: "ready",
  createdAt: "",
  summary: "",
  text: "1931",
  personIds: ["ana"],
  claims: [
    {
      id: "a",
      personId: "ana",
      certainty: "pending",
      statement: "Nació en 1931",
      quote: "1931",
    },
  ],
  relationships: [],
  events: [],
};
const library: Library = {
  people: [person("ana", "eva"), person("eva", "ana")],
  conversations: [memory],
};
const inbox = (data: Library, ...later: string[]) =>
  reviewInbox(data, new Set(later));

test("una contradicción con dos enlaces cuenta una vez y se ordena antes del par recíproco", () => {
  const tasks = inbox({
    ...library,
    conversations: [
      {
        ...memory,
        claims: [{ ...claim, certainty: "contradictory" }],
        pendingLinks: [link],
        evidenceLinks: [link],
      },
    ],
  });
  assert.deepEqual(
    tasks.map((t) => t.category),
    ["conflict", "duplicate"],
  );
  assert.deepEqual(tasks[0].people, ["ana", "eva"]);
  assert.equal(tasks[1].sources.length, 2);
});
test("el aplazamiento afecta al testimonio, aunque el documento comparta identificadores", () => {
  const tasks = inbox(
    {
      people: [],
      conversations: [{ ...memory, evidenceLinks: [link] }],
      documents: [doc],
    },
    "a",
  );
  assert.deepEqual(
    tasks.map((t) => [t.category, t.state]),
    [
      ["relationship", "later"],
      ["document", "pending"],
    ],
  );
  assert.deepEqual(tasks[1].sources[0].target, {
    kind: "document",
    id: "c",
    citation: "a",
  });
  const confirmed = inbox(
    {
      people: [],
      conversations: [
        { ...memory, claims: [{ ...claim, certainty: "confirmed" }] },
      ],
    },
    "a",
  );
  assert.equal(confirmed[0].state, "done");
});
test("dos años incompatibles forman una duda con las dos fuentes originales", () => {
  const event = {
    id: "e",
    conversationId: "c",
    type: "nacimiento",
    year: 1930,
    place: null,
    description: "Nacimiento",
    personIds: ["ana"],
    claimIds: ["a"],
    certainty: "pending" as const,
  };
  const tasks = inbox({
    people: [person("ana")],
    conversations: [
      { ...memory, segments: [{ ...segment, speaker: null }], events: [event] },
    ],
    documents: [{ ...doc, events: [{ ...event, year: 1931 }] }],
  });
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].category, "conflict");
  assert.deepEqual(
    tasks[0].sources.map((s) => s.target.kind),
    ["memory", "document"],
  );
});
test("agrupa una voz por grabación y conserva las excepciones de cada fragmento", () => {
  const segments = [
    segment,
    { ...segment, id: "s2" },
    {
      ...segment,
      id: "s3",
      voiceOverride: { personId: "ana", revision: 1, inherit: false },
    },
  ];
  const tasks = inbox({
    people: [person("ana")],
    conversations: [
      { ...memory, claims: [], segments },
      { ...memory, id: "c2", claims: [], segments: [segment] },
    ],
  });
  assert.deepEqual(
    tasks.map((t) => t.state),
    ["pending", "done", "pending"],
  );
  assert.deepEqual(tasks[1].people, ["ana"]);
});
test("el archivo repetido se cuenta una vez por grupo y se conserva la incidencia de lectura", () => {
  const tasks = inbox({
    people: [],
    conversations: [],
    documents: [
      { ...doc, claims: [], identicalFiles: ["b", "z"] },
      {
        ...doc,
        id: "b",
        claims: [],
        status: "failed",
        identicalFiles: ["c", "z"],
      },
      { ...doc, id: "z", claims: [], identicalFiles: ["c", "b"] },
    ],
  });
  assert.deepEqual(
    tasks.map((t) => t.category),
    ["duplicate", "document"],
  );
  assert.equal(tasks[0].sources.length, 3);
  assert.ok(tasks.every((t) => t.sources.length));
});
test("la rama sigue descendientes y termina incluso con ciclos", () => {
  const graph = {
    parentsByChild: new Map([
      ["eva", new Set(["ana", "juan"])],
      ["luz", new Set(["eva"])],
      ["ana", new Set(["luz"])],
    ]),
    partners: [],
    siblings: [],
    inferredSiblingParents: false,
    inconsistentPeople: [],
  };
  assert.deepEqual([...reviewScope(graph, "ana", false)], ["ana"]);
  assert.deepEqual([...reviewScope(graph, "ana", true)], ["ana", "eva", "luz"]);
});

test("una coincidencia fuera de las tres primeras abre su ficha con el candidato seleccionado", () => {
  const ids = ["b", "c", "d", "e"];
  const tasks = inbox({
    people: [person("ana", ...ids), ...ids.map((id) => person(id))],
    conversations: [],
  });
  assert.equal(tasks.length, 4);
  assert.deepEqual(tasks[3].sources[0].target, {
    kind: "person",
    id: "ana",
    candidate: "e",
  });
});

test("separar identificación de la persona y confirmación de su dato sin repetir la misma persona pendiente", () => {
  const pending = person("id", "ana");
  const tasks = inbox({
    people: [person("ana")],
    conversations: [{ ...memory, pendingPeople: [pending, pending] }],
  });
  assert.deepEqual(
    tasks.map((t) => t.category),
    ["duplicate", "fact"],
  );
  assert.deepEqual(tasks[0].sources[0].target, {
    kind: "memory",
    id: "c",
    people: true,
  });
  assert.ok(tasks[0].people.includes("ana"));
});
