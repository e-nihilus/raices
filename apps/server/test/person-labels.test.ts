import test from "node:test";
import assert from "node:assert/strict";
import type { FamilyEvent, Library } from "@raices/shared";
import { libraryIndex } from "../../mobile/src/lib/library-index.ts";

function person(id: string, name = "Ana Ruiz", aliases: string[] = []) {
  return { id, name, aliases, candidateIds: [] };
}
function birth(
  personId: string,
  year: number | null,
  place: string | null,
): FamilyEvent {
  return {
    id: personId + "-birth",
    conversationId: "audio",
    description: "Nacimiento",
    type: "nacimiento",
    year,
    place,
    certainty: "confirmed",
    personIds: [personId],
    claimIds: [],
  };
}
function family(events: FamilyEvent[] = []): Library {
  return {
    people: [person("a"), person("b"), person("c", "Leo")],
    conversations: [
      {
        id: "audio",
        title: "Recuerdos",
        createdAt: "2026",
        duration: 1,
        status: "ready",
        summary: "",
        error: null,
        segments: [],
        claims: [],
        bookmarks: [],
        events,
      },
    ],
  };
}
test("año sin fecha completa y lugar sin año se muestran sin inventar el resto", () => {
  const data = family([birth("a", 1932, null), birth("b", null, "Jaén")]);
  const before = structuredClone(data);
  const index = libraryIndex(data);
  assert.equal(index.personName("a"), "Ana Ruiz · 1932");
  assert.equal(index.personOption("b", true), "Ana Ruiz · Jaén");
  assert.equal(index.personOption("c", true), "Leo");
  assert.deepEqual(data, before);
});
test("el parentesco usa la referencia y el año de la ficha tiene prioridad", () => {
  const data = family([birth("a", 1950, null)]);
  data.referencePersonId = "c";
  data.birthdays = { a: "1949-02-02", b: "2001-02-29" };
  data.relationships = [
    { id: "r", claimId: "", fromId: "a", toId: "c", type: "madre" },
  ];
  const index = libraryIndex(data);
  assert.equal(index.personOption("a"), "Ana Ruiz · madre · 1949");
  assert.equal(index.personName("b"), "Ana Ruiz");
  assert.equal(index.personOption("c", true), "Leo · Tú");
  assert.equal(index.personOption("c"), "Leo");
});
test("no atribuye eventos de grupo, datos dudosos, contradictorios o de otro tipo", () => {
  const index = libraryIndex(
    family([
      { ...birth("a", 1912, "Cádiz"), personIds: ["a", "b"] },
      { ...birth("b", 1998, "León"), type: "viaje" },
      { ...birth("a", 1948, "Lugo"), certainty: "approximate" },
      birth("b", 1940, "Sevilla"),
      birth("b", 1950, "Madrid"),
    ]),
  );
  assert.equal(index.personName("a"), "Ana Ruiz · a");
  assert.equal(index.personName("b"), "Ana Ruiz · b");
});
test("solo añade sufijos a los empates reales y amplía los que también coinciden", () => {
  const people = [
    person("id-A123456", "José", ["Pepe", "Josele"]),
    person("id-B123456", "JOSE", ["Josele", "Pepe"]),
    person("id-C123456", "José", ["Pepe Luis"]),
  ];
  const index = libraryIndex({ people, conversations: [] });
  assert.equal(
    index.personOption(people[0].id),
    "José · Pepe · Josele · A123456",
  );
  assert.equal(
    index.personOption(people[1].id),
    "JOSE · Josele · Pepe · B123456",
  );
  assert.equal(index.personOption(people[2].id), "José · Pepe Luis");
  const updated = libraryIndex({
    people: people.slice(0, 1),
    conversations: [],
  });
  assert.equal(updated.personOption(people[0].id), "José · Pepe · Josele");
});
