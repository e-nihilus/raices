import test from "node:test";
import assert from "node:assert/strict";
import type { ArchivePlan, Conversation } from "@raices/shared";
import {
  changeFavorites,
  prepareSelection,
} from "../../mobile/src/lib/memory-batch.ts";

const remote = {
  id: "remote",
  title: "Recuerdo",
  createdAt: "2026-01-01",
  status: "ready" as const,
  segments: [{ id: "s", start: 0, end: 1, text: "Texto", speaker: "Voz" }],
};
const local = {
  ...remote,
  id: "local",
  status: "local" as const,
  audioUri: "private",
  segments: [],
};
const file = {
  id: remote.id,
  kind: "audio" as const,
  excluded: false,
  url: "/export/file/audio/remote",
  size: 5,
  mime: "audio/mp4",
};
const available = new Map([
  [local.id, local.id],
  [remote.id, remote.id],
]);
const archive: ArchivePlan = {
  data: { conversations: [remote] },
  files: [file, { ...file, kind: "document" }, { ...file, kind: "answer" }],
  stamp: "1",
  account: {},
  excluded: 0,
};
const inventory = { stamp: "1", files: [file] };
const check = () => {};
test("favoritos aplica una sola escritura por lote y no duplica participantes ni modifica los originales", async () => {
  const initial = new Set(["remote", "other"]);
  let writes = 0;
  const results = await changeFavorites(
    ["local", "remote", "local", "missing"],
    available,
    initial,
    true,
    async (ids) => {
      writes++;
      assert.deepEqual([...ids], ["remote", "other", "local"]);
    },
  );
  assert.equal(writes, 1);
  assert.equal(results.size, 3);
  assert.equal(results.get("missing")?.ok, false);
  assert.equal(results.get("local")?.ok, true);
  assert.deepEqual([...initial], ["remote", "other"]);
  await changeFavorites(["remote"], available, initial, false, async (ids) =>
    assert.deepEqual([...ids], ["other"]),
  );
});
test("fallo de almacenamiento afecta solo a cambios necesarios, sin modificar la selección anterior", async () => {
  const initial = new Set(["local"]);
  const results = await changeFavorites(
    ["remote", "local"],
    available,
    initial,
    true,
    async () => {
      throw Error("sin espacio");
    },
  );
  assert.equal(results.get("remote")?.ok, false);
  assert.equal(results.get("local")?.ok, true);
  assert.deepEqual([...initial], ["local"]);
  let writes = 0;
  await changeFavorites(["local"], available, initial, true, async () => {
    writes++;
  });
  assert.equal(writes, 0);
});
test("una copia parcial omite audios perdidos, permisos excluidos y elementos ausentes sin filtrar datos de otros recuerdos", async () => {
  const denied = { ...local, id: "denied" };
  const lost = { ...local, id: "lost", audioUri: "unreadable" };
  const items = [remote, local, denied, lost];
  const snapshot = structuredClone(items);
  const plan = await prepareSelection(
    ["remote", "denied", "lost", "remote", "missing"],
    items,
    archive,
    { ...inventory, files: [file, { ...file, id: "denied", excluded: true }] },
    async (uri) => {
      assert.equal(uri, "unreadable");
      throw Error();
    },
    check,
  );
  assert.deepEqual(
    plan.sources.map((s) => s.uri),
    [file.url],
  );
  assert.deepEqual(plan.conversations, [
    {
      id: "remote",
      title: remote.title,
      createdAt: remote.createdAt,
      segments: [{ start: 0, end: 1, text: "Texto" }],
    },
  ]);
  assert.equal(plan.results.size, 4);
  for (const id of ["denied", "lost", "missing"])
    assert.equal(plan.results.get(id)?.ok, false);
  assert.deepEqual(items, snapshot);
});
test("copia local sin URI en el índice y transcripción remota sin audio ni datos en caché", async () => {
  const original = { ...remote, audioUri: "secret", title: "antiguo" };
  const plan = await prepareSelection(
    ["local", "remote"],
    [local, original],
    { ...archive, files: [] },
    { stamp: "1", files: [] },
    async () => 12,
    check,
  );
  assert.equal(plan.sources.length, 1);
  assert.equal(plan.sources[0].size, 12);
  assert(!JSON.stringify(plan.conversations).includes("private"));
  assert.equal(plan.conversations[1].title, remote.title);
  assert.match(plan.results.get("remote")!.message, /Solo transcripción/);
});
test("cancelar la comprobación detiene el lote antes de leer el siguiente original", async () => {
  let reads = 0;
  await assert.rejects(
    prepareSelection(
      ["local", "other"],
      [local, { ...local, id: "other" }],
      null,
      null,
      async () => ++reads,
      () => {
        if (reads) throw Error("cancelada");
      },
    ),
    /cancelada/,
  );
  assert.equal(reads, 1);
});
test("no se exporta una copia remota eliminada aunque quede un audio en caché", async () => {
  const item: Partial<Conversation> = { audioUri: "private" };
  const plan = await prepareSelection(
    ["remote"],
    [{ ...remote, audioUri: item.audioUri }],
    { ...archive, data: { conversations: [] } },
    inventory,
    async () => 12,
    check,
  );
  assert.equal(plan.sources.length, 0);
  assert.equal(plan.conversations.length, 0);
  assert.equal(plan.results.get("remote")?.ok, false);
});
