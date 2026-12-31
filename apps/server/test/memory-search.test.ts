import test from "node:test";
import assert from "node:assert/strict";
import type { Library, Conversation, Person } from "@raices/shared";
import {
  groupMemories,
  memoryResults,
  type MemoryFilter,
} from "../../mobile/src/lib/memory-filters.ts";
import { createLibraryReader } from "../../mobile/src/lib/library-index.ts";
import {
  applySync,
  type CachedLibrary,
} from "../../mobile/src/lib/library-sync.ts";

function record(
  id: string,
  text: string,
  participantIds: string[] = [],
): Conversation {
  return {
    id,
    status: "ready",
    title: "Días de verano",
    summary: "Visita a Málaga",
    createdAt: "2026",
    duration: 2,
    error: null,
    claims: [],
    bookmarks: [],
    events: [],
    participantIds,
    segments: [
      { id: "1", speaker: null, start: 0, end: 1, text },
      { id: "2", speaker: null, start: 1, end: 2, text: "con mi abuelo" },
    ],
  };
}
const guest: Person = {
  id: "p",
  name: "José Pérez",
  aliases: ["Tío Pepe", "Pepín"],
  candidateIds: [],
};

function searches() {
  const read = createLibraryReader();
  return (
    data: Library,
    query: string,
    filter: MemoryFilter = "all",
    account = "a",
  ) =>
    memoryResults(
      groupMemories(data.conversations).groups,
      filter,
      query,
      read(account, data).matchesMemory,
    );
}

test("busca por título, resumen, fragmentos, nombres y alias sin alterar orden ni filtros", () => {
  const find = searches();
  const first = record("a", "Viajé en tren", ["p"]);
  const second = record("b", "Jose iba en coche");
  second.status = "local";
  const data = { conversations: [second, first], people: [guest] };
  for (const term of ["  JOSE  ", "José", "Jose\u0301"])
    assert.deepEqual(find(data, term).list, [second, first]);
  for (const term of [
    "viaje en tren con mi",
    "josé perez",
    "TIO PEPE",
    "pepin",
  ]) {
    assert.deepEqual(find(data, term).list, [first]);
    assert.equal(find(data, term, "local").state, "filtered");
  }
  for (const term of ["dias", "malaga", "abuelo"])
    assert.deepEqual(find(data, term).list, [second, first]);
  assert.equal(find(data, "pepe pepin").state, "noMatch");
  assert.equal(find({ ...data, people: [] }, "Pepe").state, "noMatch");
  assert.equal(
    find({ ...data, conversations: [second] }, "Pepe").state,
    "noMatch",
  );
});

test("reutiliza entradas y actualiza solo los textos o las personas que cambian", () => {
  const find = searches();
  let reads = 0;
  let aliases = 0;
  function tracked(id: string, text: string) {
    const c = record(id, text, ["p"]);
    const segments = c.segments;
    return {
      ...c,
      get segments() {
        reads++;
        return segments;
      },
    };
  }
  const person = {
    ...guest,
    get aliases() {
      aliases++;
      return guest.aliases;
    },
  };
  const original: CachedLibrary = {
    syncRevision: "a",
    people: [person],
    documents: [],
    conversations: [tracked("a", "Primero"), tracked("b", "Segundo")],
  };
  find(original, "");
  assert.equal(reads, 0);
  assert.equal(find(original, "pepin").list.length, 2);
  assert.equal(find(original, "pepe").list.length, 2);
  assert.deepEqual([reads, aliases], [2, 1]);
  const renamed = applySync(
    original,
    {
      type: "delta",
      base: "a",
      revision: "b",
      changes: {
        people: {
          upsert: [{ ...guest, name: "Lucía", aliases: ["Luz"] }],
          deleted: [],
        },
      },
      meta: {},
    },
    "now",
  );
  assert.equal(find(renamed, "pepin").list.length, 0);
  assert.equal(find(renamed, "luz").list.length, 2);
  assert.equal(reads, 2);
  const corrected = {
    ...renamed,
    conversations: [tracked("a", "Corrección"), original.conversations[1]],
  };
  assert.equal(find(corrected, "primero").list.length, 0);
  assert.equal(find(corrected, "correccion").list.length, 1);
  assert.equal(reads, 3);
  const removed = {
    ...corrected,
    conversations: corrected.conversations.slice(1),
  };
  assert.equal(find(removed, "correccion").list.length, 0);
  assert.equal(reads, 3);
  assert.equal(find(removed, "luz", "all", "b").list.length, 1);
  assert.equal(reads, 4);
  assert.equal(
    find({ ...removed, people: [guest] }, "luz", "all", "b").list.length,
    0,
  );
});

test("cambiar los participantes o eliminar el vínculo descarta las coincidencias anteriores", () => {
  const find = searches();
  const c = record("one", "Recuerdo", ["p"]);
  const people = [
    guest,
    { ...guest, id: "q", name: "María", aliases: ["Mar"] },
  ];
  const data = { people, conversations: [c] };
  assert.equal(find(data, "Maria").list.length, 0);
  const other = { people, conversations: [{ ...c, participantIds: ["q"] }] };
  assert.equal(find(other, "Maria").list.length, 1);
  assert.equal(find(other, "Pepe").list.length, 0);
  assert.equal(
    find({ people, conversations: [{ ...c, participantIds: [] }] }, "Pepe").list
      .length,
    0,
  );
});
