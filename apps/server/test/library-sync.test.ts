import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import type { Library } from "@raices/shared";
import { createLibrarySync } from "../src/library-sync.ts";
import {
  applySync,
  markChanged,
  offlineRequest,
  retiredCopies,
  type CachedLibrary,
} from "../../mobile/src/lib/library-sync.ts";

const empty: Library = {
  conversations: [],
  documents: [],
  people: [],
  relationships: [],
};
test("índice privado, detalle a demanda, actualización desde dos dispositivos y recuperación completa", async (t) => {
  assert(!process.env.DATABASE_URL && !process.env.SUPABASE_URL);
  const { createDatabase } = await import("../src/db.ts");
  const { createAccount, createSession } = await import("../src/auth.ts");
  const { createApp } = await import("../src/app.ts");
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const a = await createAccount(db, "ana", "example-pass");
  const b = await createAccount(db, "bea", "example-pass");
  assert(a && b);
  const first = await createSession(db, a.id);
  const second = await createSession(db, a.id);
  const other = await createSession(db, b.id);
  const [{ family_id }] = await db.all(
    "SELECT family_id FROM app_family_members WHERE user_id=?",
    [a.id],
  );
  for (const id of ["uno", "dos"]) {
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,?,'2026','ready','file','audio/wav')",
      [id, family_id, "Privado " + id],
    );
    await db.all(
      "INSERT INTO segments(id,conversation_id,start_time,end_time,text) VALUES(?,?,0,1,'Texto secreto')",
      [id, id],
    );
  }
  const url = "http://127.0.0.1:" + address.port;
  async function post(body: unknown, token = first, status = 200) {
    const res = await fetch(url + "/library/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status);
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
    return res.json();
  }
  const get = async () =>
    (
      await fetch(url + "/library", {
        headers: { Authorization: "Bearer " + first },
      })
    ).json();
  await post({ mode: "index" }, "", 401);
  const index = await post({ mode: "index" });
  assert.deepEqual(index.collections.conversations.sort(), ["dos", "uno"]);
  assert(!JSON.stringify(index).includes("secreto"));
  const detail = {
    mode: "detail",
    collection: "conversations",
    ids: ["uno"],
    revision: index.revision,
  };
  const { items } = await post(detail);
  assert.equal(items.length, 1);
  assert.equal(items[0].segments[0].text, "Texto secreto");
  await post({ ...detail, ids: Array(101).fill("uno") }, first, 400);
  await post(detail, other, 409);
  const full = await post(offlineRequest(empty));
  assert.equal(full.type, "full");
  assert.deepEqual(full.data, await get());
  const start = applySync(empty, full, "initial");
  const unchanged = await post(offlineRequest(start));
  assert.equal(unchanged.type, "unchanged");
  assert.strictEqual(applySync(start, unchanged, "ignored"), start);
  const foreign = await post(offlineRequest(start), other);
  assert.equal(foreign.type, "full");
  assert.deepEqual(foreign.data.conversations, []);
  const rename = async (id: string, token: string, title = "Nuevo " + id) => {
    const res = await fetch(url + "/conversations/" + id, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title }),
    });
    assert(res.ok);
  };
  await Promise.all([rename("uno", first), rename("dos", second)]);
  await post(detail, first, 409);
  const edits = await post(offlineRequest(start));
  assert.equal(edits.type, "delta");
  assert.equal(edits.changes.conversations.upsert.length, 2);
  const synced = applySync(start, edits, "edited");
  assert.deepEqual(synced.conversations.map((c) => c.title).sort(), [
    "Nuevo dos",
    "Nuevo uno",
  ]);
  await Promise.all([rename("dos", first, "A"), rename("dos", second, "B")]);
  const [left, right] = await Promise.all([
    post(offlineRequest(synced), first),
    post(offlineRequest(synced), second),
  ]);
  const resultA = applySync(synced, left, "A");
  const resultB = applySync(synced, right, "B");
  assert.deepEqual(resultA.conversations, resultB.conversations);
  const title = resultA.conversations.find((c) => c.id === "dos")?.title;
  assert(title === "A" || title === "B");
  assert.equal(
    title,
    (await get()).conversations.find((c: { id: string }) => c.id === "dos")
      .title,
  );
  await db.all("DELETE FROM conversations WHERE id='uno'");
  const change = await post(offlineRequest(resultA));
  assert.deepEqual(change.changes.conversations.deleted, ["uno"]);
  const latest = applySync(resultA, change, "latest");
  assert.throws(() => applySync(latest, edits, "late"), SyntaxError);
  const fresh = await post({ mode: "offline", revision: randomUUID() });
  assert.equal(fresh.type, "full");
  assert.deepEqual(fresh.data, await get());
  assert.deepEqual(
    JSON.parse(JSON.stringify(latest.conversations)),
    fresh.data.conversations,
  );
});

test("revisiones caducadas, metadatos, orden, permisos y grabaciones sin enviar", () => {
  let now = 0;
  const sync = createLibrarySync(() => now);
  const data: Library = {
    ...empty,
    people: ["a", "b"].map((id) => ({
      id,
      name: id,
      aliases: [],
      candidateIds: [],
    })),
    birthdays: { a: "2000-01-01" },
  };
  const initial = sync("f", "u", data, { mode: "offline" });
  assert(initial.type === "full");
  const first = applySync(empty, initial, "initial");
  const next = { ...empty, people: [data.people[1], data.people[0]] };
  const delta = sync("f", "u", next, offlineRequest(first));
  assert(delta.type === "delta");
  const current = applySync(first, delta, "second");
  assert.deepEqual(current.people, next.people);
  assert.equal(current.birthdays, undefined);
  assert.equal(sync("f", "other", next, offlineRequest(current)).type, "full");
  assert.equal(sync("other", "u", next, offlineRequest(current)).type, "full");
  const item = {
    id: "remote",
    title: "A",
    createdAt: "2026",
    duration: 1,
    status: "ready" as const,
    summary: "",
    bookmarks: [],
    segments: [],
    events: [],
    claims: [],
    error: null,
  };
  const local = {
    ...item,
    id: "pending",
    status: "local" as const,
    audioUri: "idb:pending",
  };
  const pending: CachedLibrary = { ...current, conversations: [local] };
  const add = sync(
    "f",
    "u",
    { ...next, conversations: [item] },
    offlineRequest(pending),
  );
  assert(add.type === "delta");
  const added = applySync(pending, add, "added");
  assert(added.conversations.includes(local));
  const optimistic = markChanged(
    {
      ...added,
      conversations: [
        local,
        { ...item, title: "otro", audioUri: "idb:remote" },
      ],
    },
    ["remote"],
  );
  const reverted = sync(
    "f",
    "u",
    { ...next, conversations: [item] },
    offlineRequest(optimistic),
  );
  assert(reverted.type === "delta");
  const repaired = applySync(optimistic, reverted, "repaired");
  assert.equal(
    repaired.conversations.find((c) => c.id === item.id)?.title,
    "A",
  );
  const withdrawn = sync(
    "f",
    "u",
    { ...next, conversations: [{ ...item, audioAvailable: false }] },
    offlineRequest(repaired),
  );
  assert(withdrawn.type === "delta");
  const result = applySync(repaired, withdrawn, "withdrawn");
  assert.deepEqual(retiredCopies(repaired, result), ["idb:remote"]);
  now += 30 * 60_000;
  const expired = sync("f", "u", empty, offlineRequest(result));
  assert(expired.type === "full");
  assert.deepEqual(applySync(result, expired, "expired").conversations, [
    local,
  ]);
});

test("borrados de documentos, personas y vínculos no se mezclan aunque coincidan sus identificadores", () => {
  const sync = createLibrarySync();
  const id = "coincidente";
  const data: Library = {
    ...empty,
    documents: [
      {
        id,
        title: "Carta",
        fileName: "carta.txt",
        mimeType: "text/plain",
        kind: "other",
        status: "ready",
        createdAt: "2026",
        text: "Original",
        summary: "",
        personIds: [],
        claims: [],
        events: [],
        relationships: [],
        error: null,
      },
    ],
    people: [
      { id, name: "Ana", aliases: [], candidateIds: [] },
      { id: "otra", name: "Bea", aliases: [], candidateIds: [] },
    ],
    relationships: [
      { id, fromId: id, toId: "otra", type: "progenitor", claimId: "" },
    ],
  };
  const full = sync("f", "u", data, { mode: "offline" });
  assert(full.type === "full");
  const cached = applySync(empty, full, "before");
  const edited = { ...empty, people: [{ ...data.people[1], name: "Berta" }] };
  const delta = sync("f", "u", edited, offlineRequest(cached));
  assert(delta.type === "delta");
  for (const kind of ["people", "documents", "relationships"] as const)
    assert.deepEqual(delta.changes[kind]?.deleted, [id]);
  const after = applySync(cached, delta, "now");
  assert.deepEqual(after.people, edited.people);
  assert.deepEqual(after.relationships, []);
  assert.deepEqual(after.documents, []);
  assert.throws(
    () =>
      applySync(
        cached,
        {
          ...delta,
          changes: {
            people: { upsert: [], deleted: [], order: ["otra", "otra"] },
          },
        },
        "now",
      ),
    SyntaxError,
  );
  assert.equal(cached.documents?.[0].text, "Original");
});
