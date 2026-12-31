import assert from "node:assert/strict";
import test from "node:test";
import {
  groupMemories,
  memoryResults,
} from "../../mobile/src/lib/memory-filters.ts";

const memories = [
  { id: 1, status: "local" },
  { id: 2, status: "queued" },
  { id: 3, status: "transcribing" },
  { id: 4, status: "extracting" },
  { id: 5, status: "ready" },
  { id: 6, status: "failed" },
] as const;

const story = {
  ...memories[4],
  title: "Vacaciones",
  summary: "Viaje en tren",
  segments: [
    { id: "s1", start: 0, end: 2, text: "Llegamos a Granada", speaker: null },
  ],
};
const failed = { ...memories[5], title: "Infancia", summary: "", segments: [] };
const { groups: library } = groupMemories([story, failed]);

test("solo una biblioteca sin recuerdos invita a grabar, incluso con una consulta anterior", () => {
  const { groups } = groupMemories([]);
  for (const query of ["", "Granada"]) {
    assert.deepEqual(memoryResults(groups, "all", query), {
      state: "empty",
      list: [],
    });
  }
});

test("una consulta sin coincidencias se puede borrar sin perder el filtro", () => {
  for (const filter of ["all", "failed"] as const) {
    assert.deepEqual(memoryResults(library, filter, "Roma"), {
      state: "noMatch",
      list: [],
    });
    assert.deepEqual(memoryResults(library, filter, "").list, library[filter]);
  }
});

test("quitar el filtro recupera coincidencias por título, resumen o transcripción", () => {
  for (const query of ["Vacaciones", "tren", "  GRANADA  "]) {
    assert.deepEqual(memoryResults(library, "failed", query), {
      state: "filtered",
      list: [],
    });
    assert.deepEqual(memoryResults(library, "all", query), {
      state: "results",
      list: [story],
    });
  }
});

test("el aviso sin errores conserva la lista y no se muestra si hay fallos o una búsqueda", () => {
  const { groups } = groupMemories([story]);
  assert.deepEqual(memoryResults(groups, "all", "  "), {
    state: "noFailures",
    list: [story],
  });
  assert.equal(memoryResults(groups, "all", "tren").state, "results");
  assert.equal(memoryResults(library, "all", "").state, "results");
  assert.equal(memoryResults(library, "ready", "").state, "results");
});

test("los seis estados se reparten sin duplicados y los fallos no están en proceso", () => {
  const { groups, filters } = groupMemories(memories);
  assert.deepEqual(groups.all, memories);
  assert.deepEqual(groups.local, [memories[0]]);
  assert.deepEqual(groups.processing, memories.slice(1, 4));
  assert.deepEqual(groups.ready, [memories[4]]);
  assert.deepEqual(groups.failed, [memories[5]]);

  const ids = filters.flatMap(([key]) =>
    key === "all" ? [] : groups[key].map((item) => item.id),
  );
  assert.equal(ids.length, groups.all.length);
  assert.equal(new Set(ids).size, groups.all.length);
});

test("Todos sigue visible aunque no haya recuerdos", () => {
  const { groups, filters } = groupMemories([]);
  assert.deepEqual(filters, [["all", "Todos"]]);
  assert.equal(groups.all.length, 0);
});

test("al terminar el último trabajo desaparece Procesando y se conserva el orden", () => {
  const { groups, filters } = groupMemories([
    memories[4],
    { ...memories[1], status: "ready" },
    memories[5],
  ]);
  assert.deepEqual(
    filters.map(([key]) => key),
    ["all", "ready", "failed"],
  );
  assert.deepEqual(
    groups.ready.map((item) => item.id),
    [5, 2],
  );
});

test("una búsqueda vacía nunca lee el texto, incluso con un filtro que acaba de desaparecer", () => {
  const record = {
    ...story,
    get segments(): typeof story.segments {
      throw Error("La transcripción no debería leerse");
    },
  };
  const { groups } = groupMemories([record]);
  assert.strictEqual(memoryResults(groups, "all", "  ").list, groups.all);
  assert.equal(memoryResults(groups, "failed", "").state, "filtered");
});
