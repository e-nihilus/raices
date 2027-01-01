import assert from "node:assert/strict";
import test from "node:test";
import { createLibraryStore } from "../../mobile/src/lib/library-store.ts";
import {
  withParticipant,
  withCouple,
  withProcessingChanges,
  withUpload,
} from "../../mobile/src/lib/library-changes.ts";
import { libraryIndex } from "../../mobile/src/lib/library-index.ts";
import {
  offlineRequest,
  type CachedLibrary,
} from "../../mobile/src/lib/library-sync.ts";

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}

function repair(data: CachedLibrary) {
  const request = offlineRequest(data);
  assert.equal(request.mode, "offline");
  return request.repair;
}

const initial: CachedLibrary = {
  syncRevision: "v1",
  people: [{ id: "p", name: "Rosa", aliases: [], candidateIds: [] }],
  conversations: [
    {
      id: "c",
      title: "Verano",
      createdAt: "2026-07-12T12:00:00Z",
      duration: 61,
      status: "local",
      error: null,
      summary: "",
      segments: [],
      claims: [],
      events: [],
      bookmarks: [],
    },
  ],
};

test("una escritura fallida no publica datos ni bloquea la siguiente y el sondeo no escribe", async () => {
  const saved: string[] = [];
  const published: string[] = [];
  const store = createLibraryStore(
    initial,
    async (owner, key, json) => {
      assert.equal(owner, "a");
      assert.equal(key, "raices-library-a-v1");
      const id = JSON.parse(json).referencePersonId;
      saved.push(id);
      if (id === "rechazada") throw Error("Sin espacio");
    },
    (data) => published.push(data.referencePersonId!),
  );
  store.open("a");
  const first = store.commit({ ...initial, referencePersonId: "rechazada" });
  const second = store.commit((prev) => {
    assert.equal(prev, initial);
    return { ...prev, referencePersonId: "guardada" };
  });
  const transient = store.transient((prev) => {
    assert.equal(prev.referencePersonId, "guardada");
    return { ...prev, referencePersonId: "temporal" };
  });
  await assert.rejects(first, /Sin espacio/);
  await Promise.all([second, transient, store.settled()]);
  await store.commit((prev) => prev);
  assert.deepEqual(saved, ["rechazada", "guardada"]);
  assert.deepEqual(published, ["guardada", "temporal"]);
});

test("el cambio de cuenta descarta una publicación en curso y las escrituras antiguas en espera", async () => {
  const entered = gate();
  const release = gate();
  const writes: string[] = [];
  const published: string[] = [];
  const store = createLibraryStore(
    initial,
    async (owner, key) => {
      writes.push(key);
      if (owner === "a") {
        entered.resolve();
        await release.promise;
      }
    },
    (data) => published.push(data.referencePersonId!),
  );
  const generation = store.open("a");
  const first = store.commit({ ...initial, referencePersonId: "privada" });
  const second = store.commit({ ...initial, referencePersonId: "anterior" });
  await entered.promise;
  store.close(generation);
  store.open("b");
  store.close(generation);
  const last = store.commit({ ...initial, referencePersonId: "nueva" });
  release.resolve();
  await Promise.all([first, second, last]);
  assert.deepEqual(writes, ["raices-library-a-v1", "raices-library-b-v1"]);
  assert.deepEqual(published, ["nueva"]);
});

test("las ediciones de participantes y el estado de subida conservan el recuerdo original", () => {
  const index = libraryIndex(initial);
  assert.throws(
    () => withParticipant(initial, index, "c", "ausente", true),
    /han cambiado/,
  );
  const local = withParticipant(initial, index, "c", "p", true);
  const uploaded = withUpload(local, "c", "queued");
  assert.equal(initial.conversations[0].participantIds, undefined);
  assert.equal(local.conversations[0].status, "local");
  assert.deepEqual(uploaded.conversations[0].participantIds, ["p"]);
  assert.deepEqual(repair(uploaded), { conversations: ["c"] });
  assert.throws(
    () => withParticipant(uploaded, libraryIndex(uploaded), "c", "p", false),
    /han cambiado/,
  );
  const processing = withProcessingChanges(initial, {
    ...initial,
    conversations: uploaded.conversations,
  });
  assert.deepEqual(repair(processing), { conversations: ["c"] });
});

test("al actualizar una pareja en orden inverso solo se sustituyen los vínculos de pareja", () => {
  const old = {
    id: "old",
    fromId: "a",
    toId: "b",
    type: "pareja",
    claimId: "1",
  };
  const other = { ...old, id: "other", toId: "c" };
  const parent = { ...old, id: "parent", type: "madre" };
  const next = { ...old, id: "new", fromId: "b", toId: "a", type: "divorcio" };
  const library = { ...initial, relationships: [old, other, parent] };
  const result = withCouple(library, next);
  assert.deepEqual(result.relationships, [other, parent, next]);
  assert.deepEqual(repair(result), {
    relationships: ["old", "new"],
  });
  assert.equal(library.relationships[0], old);
});
