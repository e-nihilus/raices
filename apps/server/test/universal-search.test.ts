import test from "node:test";
import assert from "node:assert/strict";
import type { Library, Conversation, FamilyDocument } from "@raices/shared";
import { libraryIndex } from "../../mobile/src/lib/library-index.ts";
import { createUniversalSearch } from "../../mobile/src/lib/universal-search.ts";

function library(): Library {
  const quote = "Vivimos en Granada en 1954.";
  const claim = {
    id: "c",
    personId: "rosa",
    quote,
    statement: quote,
    certainty: "pending" as const,
  };
  const event = {
    id: "e",
    year: 1954,
    type: "residencia",
    description: "Llegada",
    place: "Granada",
    certainty: "confirmed" as const,
    personIds: ["rosa"],
    claimIds: ["c"],
  };
  const common = {
    id: "same",
    createdAt: "2026-01-01",
    status: "ready" as const,
    summary: "",
    error: null,
  };
  const memory: Conversation = {
    ...common,
    title: "El viaje",
    bookmarks: [],
    duration: 9,
    segments: [{ id: "s", start: 3, end: 9, speaker: null, text: quote }],
    claims: [{ ...claim, conversationId: "same", segmentId: "s" }],
    events: [{ ...event, conversationId: "same" }],
  };
  const doc: FamilyDocument = {
    ...common,
    title: "Carta",
    fileName: "carta.txt",
    mimeType: "text/plain",
    kind: "other",
    personIds: ["rosa"],
    relationships: [],
    text: quote,
    claims: [claim],
    events: [event],
  };
  return {
    referencePersonId: "eva",
    people: ["eva", "ana", "rosa", "luz", "alba", "ines"].map((id) => ({
      id,
      name: id,
      aliases: id === "rosa" ? ["Rosalía"] : [],
      candidateIds: [],
    })),
    relationships: [
      ["ana", "eva"],
      ["rosa", "ana"],
      ["luz", "rosa"],
      ["alba", "eva"],
      ["ines", "alba"],
    ].map(([fromId, toId], i) => ({
      id: String(i),
      claimId: "",
      fromId,
      toId,
      type: i === 3 ? "padre" : "madre",
    })),
    conversations: [memory],
    documents: [doc],
  };
}
function find(data: Library, from = data.referencePersonId) {
  return createUniversalSearch(data, libraryIndex(data), from);
}
test("Granada distingue audio y documento aunque coincidan sus identificadores y enlaza las dos citas", () => {
  const data = library();
  const search = find(data);
  const g = search("  GRÁNADA  ").groups;
  assert.equal(g.Recuerdos[0].title, "El viaje");
  assert.deepEqual(g.Fragmentos[0].target, {
    kind: "memory",
    id: "same",
    segment: "s",
  });
  assert.deepEqual(g.Documentos[0].target, {
    kind: "document",
    id: "same",
    citation: "c",
  });
  assert.deepEqual(
    g.Acontecimientos.map((h) => h.target),
    [g.Fragmentos[0].target, g.Documentos[0].target],
  );
  assert.match(g.Acontecimientos[0].detail, /Por confirmar/);
  assert.equal(search("1954").groups.Acontecimientos.length, 2);
  assert.equal(search("Rosalia").groups.Personas[0].target.id, "rosa");
  assert.equal(search("Rosalia").groups.Fragmentos.length, 1);
});
test("mi abuela usa la referencia activa, distingue ambas ramas y respeta la falta de referencia", () => {
  const data = library();
  const search = find(data);
  const names = (from: string | null) =>
    find(data, from)("mi abuela").groups.Personas.map((h) => h.title);
  assert.deepEqual(names("eva"), ["rosa", "ines"]);
  assert.deepEqual(names("ana"), ["luz"]);
  assert.deepEqual(names(null), []);
  assert.deepEqual(names("eliminada"), []);
  assert.equal(search("mi   abuela materna").groups.Personas[0].title, "rosa");
  assert.equal(search("mi abuela paterna").groups.Personas[0].title, "ines");
  assert.equal(search("mi abuela").groups.Acontecimientos.length, 2);
  assert.equal(find(data, "ana")("mi abuela").groups.Acontecimientos.length, 0);
  assert.equal(search("mi casa").role, undefined);
  assert.equal(find(data, "ana")("Granada").groups.Fragmentos.length, 1);
});
test("retirar el permiso y cambiar de biblioteca invalidan las coincidencias y las citas", () => {
  const data = library();
  assert.equal(find(data)("granada").groups.Documentos.length, 1);
  for (const source of [...data.conversations, ...data.documents!])
    source.media = {
      revision: 1,
      policy: "exclude",
      subjects: ["rosa"],
      tags: [],
      canEdit: true,
    };
  for (const term of ["granada", "carta", "viaje", "mi abuela"]) {
    const { Personas, ...sources } = find(data)(term).groups;
    assert.ok(Object.values(sources).every((group) => !group.length));
    if (term === "mi abuela") assert.equal(Personas.length, 2);
  }
  const other = find({ people: [], conversations: [] });
  assert.ok(
    Object.values(other("rosa").groups).every((group) => !group.length),
  );
});
test("sin consulta no lee transcripciones y una cita inexistente no respalda un acontecimiento", () => {
  const data = library();
  const memory = data.conversations[0];
  const empty = find({
    ...data,
    conversations: [
      {
        ...memory,
        get segments(): Conversation["segments"] {
          throw Error("lectura prematura");
        },
      },
    ],
  });
  assert.ok(Object.values(empty("  ").groups).every((group) => !group.length));
  memory.segments[0].text = "Otro texto";
  data.documents![0].text = "Granada, 1954.";
  const g = find(data)("granada").groups;
  assert.equal(g.Acontecimientos.length, 0);
  assert.equal(g.Fragmentos.length, 0);
  assert.equal(g.Documentos[0].target.kind, "document");
  assert.ok(
    !("citation" in g.Documentos[0].target) || !g.Documentos[0].target.citation,
  );
});
test("en una copia sin red ordena coincidencia exacta, prefijo y texto parcial y conserva homónimos", () => {
  const data = library();
  data.people = ["De Granada", "Granada centro", "Granada", "Granada"].map(
    (name, i) => ({ name, id: "p" + i, candidateIds: [], aliases: [] }),
  );
  data.relationships = [];
  const g = find(data)("granada").groups;
  assert.deepEqual(
    g.Personas.map((h) => h.target.id),
    ["p2", "p3", "p1", "p0"],
  );
  assert.notEqual(g.Personas[0].title, g.Personas[1].title);
});
