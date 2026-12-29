import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { createAccount, createSession } from "../src/auth.ts";
import { createApp } from "../src/app.ts";
import { processNext } from "../src/worker.ts";
import { cleanAccountFiles } from "../src/account-deletion.ts";
import { readAudio, saveAudio, deleteAudio } from "../src/audio.ts";
import {
  processRebuild,
  queueRebuild,
  reviewTree,
} from "../src/tree-rebuild.ts";
import type { Extraction, Segment } from "@raices/shared";

function local() {
  if (process.env.DATABASE_URL || process.env.SUPABASE_URL)
    throw Error("SQLite only");
  return createDatabase(":memory:");
}
const empty: Extraction = {
  summary: "Resumen",
  people: [],
  claims: [],
  relationships: [],
  events: [],
};
test("solo texto guarda la elección al subir, elimina mezcla y originales, exporta la transcripción", async (t) => {
  const db = local();
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const paths: string[] = [];
  t.after(async () => {
    server.close();
    await db.close();
    for (const path of paths) await deleteAudio(path);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  const user = await createAccount(db, "ana", "password123");
  const token = await createSession(db, user!.id);
  const call = (path: string, init: RequestInit = {}) =>
    fetch("http://127.0.0.1:" + address.port + path, {
      ...init,
      headers: { authorization: "Bearer " + token, ...init.headers },
    });
  const set = async (keepAudio: boolean) =>
    assert.equal(
      (
        await call("/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keepAudio, aiConsent:"v1" }),
        })
      ).status,
      200,
    );
  await set(false);
  const id = randomUUID();
  const form = new FormData();
  for (const [key, value] of Object.entries({
    id,
    title: "Entrevista",
    duration: "12",
    createdAt: new Date().toISOString(),
  }))
    form.append(key, value);
  form.append("audio", new Blob(["voz"], { type: "audio/mp4" }), "audio.mp4");
  assert.equal(
    (await call("/conversations", { method: "POST", body: form })).status,
    201,
  );
  const [row] = await db.all("SELECT * FROM conversations WHERE id=?", [id]);
  const original = row.family_id + "/" + randomUUID();
  paths.push(row.audio_path, original);
  await saveAudio(original, Buffer.from("voz"), "audio/mp4");
  await db.all(
    "INSERT INTO interview_originals(conversation_id,position,audio_path,mime_type) VALUES(?,1,?,'audio/mp4')",
    [id, original],
  );
  await set(true);
  assert.equal((await call("/conversations/" + id + "/audio-url")).status, 404);
  assert.equal(
    (await call("/conversations/" + id + "/audio-url?position=1")).status,
    404,
  );
  await processNext(db, {
    readAudio,
    transcribe: async () => [
      { id: "s", start: 0, end: 2, speaker: null, text: "Mi infancia" },
    ],
    extract: async () => empty,
  });
  assert.equal((await db.all("SELECT * FROM account_file_cleanup")).length, 2);
  await cleanAccountFiles(db);
  for (const path of paths) await assert.rejects(readAudio(path));
  const response = await call("/export/complete");
  assert.equal(response.status, 200);
  const backup = await response.json();
  assert.deepEqual(backup.files, []);
  assert.equal(backup.data.conversations[0].audioAvailable, false);
  assert.equal(backup.data.conversations[0].segments[0].text, "Mi infancia");
});

test("reconstrucción familiar desde texto corregido, revisión, conflictos y repetición sin duplicados", async (t) => {
  const db = local();
  t.after(() => db.close());
  for (const family of ["f", "other"])
    await db.all(
      "INSERT INTO families(id,name,created_at) VALUES(?,?,'2026')",
      [family, family],
    );
  for (const id of ["1", "2", "3", "other"]) {
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,summary,audio_path,mime_type,keep_audio) VALUES(?,?,?,'2026','ready','Texto manual','ausente','audio/mp4',0)",
      [id, id === "other" ? id : "f", id],
    );
    await db.all(
      "INSERT INTO segments(id,conversation_id,start_time,end_time,text,speaker) VALUES(?,?,0,1,'Texto inicial','A')",
      [id, id],
    );
    await db.all("UPDATE segments SET text=? WHERE id=?", [
      (id === "1" ? "Ana" : id === "2" ? "Lola" : "Rosa") +
        " es madre de " +
        (id === "1" ? "Luis" : id === "2" ? "Pablo" : "María"),
      id,
    ]);
  }
  for (const name of ["Luis", "Clara", "Pablo"])
    await db.all("INSERT INTO people(id,name,family_id) VALUES(?,?,'f')", [
      name,
      name,
    ]);
  await db.all(
    "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES('manual','f','Clara','Luis','madre')",
  );
  await db.all(
    "INSERT INTO conversation_speakers(conversation_id,speaker,person_id,revision,changed_by) VALUES('2','A','Pablo',1,'user')",
  );
  const seen: Segment[] = [];
  const analyze = async ([s]: Segment[]): Promise<Extraction> => {
    seen.push(s);
    const [a, b] = s.text.split(" es madre de ");
    return {
      ...empty,
      people: [
        { name: a, key: "a", aliases: [] },
        { name: b, key: "b", aliases: [] },
      ],
      claims: [
        {
          key: "c",
          personKey: "a",
          segmentId: s.id,
          quote: s.text,
          statement: s.text,
          certainty: "pending",
        },
      ],
      relationships: [
        { fromKey: "a", toKey: "b", type: "madre", claimKey: "c" },
      ],
    };
  };
  const run = async () => {
    await queueRebuild(db, "f");
    await queueRebuild(db, "f");
    while (await processRebuild(db, analyze,async()=>[])) {}
    return reviewTree(db, "f");
  };
  const first = await run();
  assert.equal(first.total, 3);
  assert.equal(first.failed, 0);
  assert.equal(seen.length, 3);
  assert.equal((seen.find((s) => s.id === "2") as any).assigned, "Pablo");
  assert.deepEqual(
    first.proposals.map((p) => p.from),
    ["Lola", "Rosa"],
  );
  assert.equal((await db.all("SELECT * FROM people")).length, 3);
  const apply = (id: string, accept = true) =>
    db.transaction((tx) => reviewTree(tx, "f", { id, accept }));
  await assert.rejects(
    db.transaction((tx) =>
      reviewTree(tx, "other", { id: first.proposals[0].id, accept: true }),
    ),
  );
  await db.all("UPDATE segments SET text='Corrección posterior' WHERE id='2'");
  await assert.rejects(apply(first.proposals[0].id));
  await db.all(
    "UPDATE segments SET text='Lola es madre de Pablo' WHERE id='2'",
  );
  await db.all(
    "INSERT INTO claims(id,conversation_id,segment_id,quote,statement,certainty) VALUES('prior','2','2','Lola es madre de Pablo','Versión inicial','pending')",
  );
  await db.all(
    "UPDATE claims SET statement='Corrección familiar' WHERE id='prior'",
  );
  await assert.rejects(apply(first.proposals[0].id));
  await db.all(
    "UPDATE claims SET statement='Versión inicial' WHERE id='prior'",
  );
  await apply(first.proposals[0].id);
  await apply(first.proposals[1].id, false);
  assert.deepEqual((await run()).proposals, []);
  assert.equal((await db.all("SELECT * FROM relationships")).length, 1);
  assert.equal((await db.all("SELECT * FROM people")).length, 4);
  assert.equal(
    (await db.all("SELECT * FROM manual_relationships"))[0].person_a,
    "Clara",
  );
  assert.equal(
    (await db.all("SELECT * FROM conversations WHERE id='2'"))[0].summary,
    "Texto manual",
  );
  assert.equal(
    (await db.all("SELECT * FROM source_segments WHERE id='2'"))[0].text,
    "Texto inicial",
  );
});

test("un fallo definitivo elimina el audio temporal, pero no los originales que se pidió conservar", async (t) => {
  const db = local();
  t.after(() => db.close());
  await db.all(
    "INSERT INTO families(id,name,created_at) VALUES('f','Familia','2026')",
  );
  for (const id of ["temporary", "saved"]) {
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type,keep_audio) VALUES(?,'f',?,'2026','queued',?,'audio/mp4',?)",
      [id, id, "f/" + id, Number(id === "saved")],
    );
    await db.all(
      "INSERT INTO processing_jobs(id,conversation_id,attempts,available_at) VALUES(?,?,2,'2026')",
      [id, id],
    );
    await processNext(db, {
      readAudio: async () => Buffer.from("voz"),
      transcribe: async () => {
        throw Error("fallo");
      },
      extract: async () => empty,
    });
  }
  assert.deepEqual(
    (await db.all("SELECT path FROM account_file_cleanup")).map(
      (row) => row.path,
    ),
    ["f/temporary"],
  );
  const { library } = await import("../src/store.ts");
  const { conversations } = await library(db, "f");
  assert.equal(
    conversations.find((c) => c.id === "temporary")?.canRetry,
    false,
  );
  assert.equal(conversations.find((c) => c.id === "saved")?.status, "failed");
});
