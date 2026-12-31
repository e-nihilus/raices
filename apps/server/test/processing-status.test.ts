import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { Library, StatusRequest } from "@raices/shared";
import {
  checkProcessing,
  hasActiveJobs,
} from "../../mobile/src/lib/processing-status.ts";

test("sondeo privado por familia, tipo, etapa y revisión", async (t) => {
  assert(!process.env.DATABASE_URL && !process.env.SUPABASE_URL);
  const { createDatabase } = await import("../src/db.ts");
  const { createApp } = await import("../src/app.ts");
  const { createAccount, createSession } = await import("../src/auth.ts");
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.close();
  });
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const url = "http://127.0.0.1:" + addr.port + "/library";
  const a = await createAccount(db, "ana", "example-pass");
  const b = await createAccount(db, "bea", "example-pass");
  assert(a && b);
  const token = await createSession(db, a.id);
  const other = await createSession(db, b.id);
  const [{ family_id }] = await db.all(
    "SELECT family_id FROM app_family_members WHERE user_id=?",
    [a.id],
  );
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type,error) VALUES('same',?,'Privado','2026','queued','file','audio/webm','Privado')",
    [family_id],
  );
  await db.all(
    "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES('same',?,'Privado','other','a.txt','text/plain','file','2026','reading')",
    [family_id],
  );
  await db.all(
    "INSERT INTO media_permissions(id,conversation_id,manager) VALUES('audio:same','same',?)",
    [a.id],
  );
  const post = (body: unknown, auth = token) =>
    fetch(url + "/status", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + auth,
      },
      body: JSON.stringify(body),
    });
  const items = [
    { kind: "audio", id: "same" },
    { kind: "document", id: "same" },
  ];
  assert.equal((await post(items, "")).status, 401);
  for (const body of [
    [],
    Array(101).fill(items[0]),
    [{ kind: "unknown", id: "same" }],
  ])
    assert.equal((await post(body)).status, 400);
  assert.deepEqual(await (await post(items, other)).json(), []);
  const read = async (batch: StatusRequest) => {
    const res = await post(batch);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("cache-control") || "", /no-store/);
    const rows = await res.json();
    for (const row of rows)
      assert.deepEqual(Object.keys(row).sort(), [
        "id",
        "kind",
        "revision",
        "status",
      ]);
    return rows;
  };
  const get = async (): Promise<Library> =>
    (
      await fetch(url, { headers: { Authorization: "Bearer " + token } })
    ).json();
  const data = await get();
  assert(hasActiveJobs(data));
  const check = (snapshot = data) =>
    checkProcessing(snapshot, read, () => false);
  assert.equal(await check(), "unchanged");
  const { processingStatuses } = await import("../src/processing-status.ts");
  let statusQueries = 0;
  const counted = {
    ...db,
    all(sql: string, params?: unknown[]) {
      statusQueries++;
      return db.all(sql, params);
    },
  };
  const batch = Array.from({ length: 100 }, (_, i) => ({
    kind: "audio" as const,
    id: i === 0 ? "same" : String(i),
  }));
  assert.equal((await processingStatuses(counted, family_id, batch)).length, 1);
  assert.equal(statusQueries, 1);
  statusQueries = 0;
  batch.pop();
  await processingStatuses(counted, family_id, [
    ...batch,
    { kind: "document", id: "same" },
  ]);
  assert.equal(statusQueries, 2);
  await db.all("UPDATE conversations SET status='extracting'");
  const updated = await check();
  assert(typeof updated !== "string");
  assert.equal(updated.conversations[0].status, "extracting");
  assert.equal(updated.documents?.[0].status, "reading");
  assert.equal(data.conversations[0].status, "queued");
  let stale = false;
  assert.equal(
    await checkProcessing(
      data,
      async (batch) => {
        const rows = await read(batch);
        stale = true;
        return rows;
      },
      () => stale,
    ),
    "unchanged",
  );
  await db.all("UPDATE media_permissions SET revision=revision+1");
  assert.equal(await check(updated), "refresh");
  const revised = await get();
  assert.equal(await check(revised), "unchanged");
  await db.all("UPDATE conversations SET error=NULL");
  assert.equal(await check(revised), "refresh");
  const retained = await get();
  await db.all("UPDATE conversations SET keep_audio=0");
  assert.equal(await check(retained), "refresh");
  const before = await get();
  assert.equal(await check(before), "unchanged");
  await db.all("UPDATE conversations SET status='ready'");
  assert.equal(await check(before), "refresh");
  const doc = await get();
  await db.all("UPDATE documents SET status='failed'");
  assert.equal(await check(doc), "refresh");
  const done = await get();
  assert(!hasActiveJobs(done));
  assert.equal(
    await checkProcessing(
      done,
      async () => assert.fail(),
      () => false,
    ),
    "unchanged",
  );
  await db.all("DELETE FROM documents");
  assert.equal(await check(doc), "refresh");
  const batches: number[] = [];
  const many = {
    ...data,
    documents: [],
    conversations: Array.from({ length: 101 }, (_, i) => ({
      ...data.conversations[0],
      id: String(i),
    })),
  };
  assert.equal(
    await checkProcessing(
      many,
      async (batch) => {
        batches.push(batch.length);
        return batch.map((item) => ({
          ...item,
          status: "queued",
          revision: data.conversations[0].processingRevision,
        }));
      },
      () => false,
    ),
    "unchanged",
  );
  assert.deepEqual(batches, [100, 1]);
});
