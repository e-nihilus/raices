import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase } from "../src/db.ts";
import { library, mergePeople } from "../src/store.ts";
import { createApp } from "./legacy-fixture.ts";
import { correctFamilyWord } from "../src/family-correction.ts";
import { answerArchive } from "../../mobile/src/lib/archive-answer.ts";

test("la migración conserva el estado anterior y la primera lectura tras varias ediciones y reinicios", async () => {
  const dir = mkdtempSync(join(tmpdir(), "raices-fixture-"));
  try {
    const file = join(dir, "test.sqlite");
    const legacy = new DatabaseSync(file);
    legacy.exec(
      readFileSync(new URL("../src/schema.sql", import.meta.url), "utf8").split(
        "BEGIN IMMEDIATE;",
      )[0],
    );
    legacy.exec(`INSERT INTO families VALUES ('f','test','today');
 INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES ('c','f','title','today','ready','file','audio/mp4');
 INSERT INTO segments VALUES ('s','c',52,59,'Texto antiguo','Hablante 1');
 INSERT INTO claims VALUES ('a','c',null,'s','Texto antiguo','Texto antiguo','pending');`);
    legacy.close();
    let db = createDatabase(file);
    await db.all(
      "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at) VALUES ('d','f','doc','Carta','x','application/pdf','path','today')",
    );
    await db.all(
      "UPDATE documents SET extracted_text='Texto antiguo' WHERE id='d'",
    );
    await db.all(
      "INSERT INTO document_claims VALUES ('dc','d',null,'Texto antiguo','Texto antiguo','confirmed')",
    );
    for (const [a, b] of [
      ["antiguo", "nuevo"],
      ["nuevo", "corregido"],
    ])
      await db.transaction((tx) => correctFamilyWord(tx, "f", a, b));
    await db.close();
    db = createDatabase(file);
    const data = await library(db, "f");
    const c = data.conversations[0],
      d = data.documents![0];
    assert.equal(c.segments[0].origin, "baseline");
    assert.equal(c.segments[0].originalText, "Texto antiguo");
    assert.equal(c.segments[0].text, "Texto corregido");
    assert.equal(c.claims[0].quoteOrigin, "baseline");
    assert.equal(c.claims[0].originalQuote, "Texto antiguo");
    assert.equal(d.origin, "capture");
    assert.equal(d.originalText, "Texto antiguo");
    assert.equal(d.claims[0].originalQuote, "Texto antiguo");
    await assert.rejects(
      db.all("UPDATE source_segments SET text='x'"),
      /protegida/,
    );
    await db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("voces por conversación con control de familia, revisión, fusión y retirada", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  const send = (path: string, method: string, body: object, token = "") =>
    fetch("http://127.0.0.1:" + addr.port + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
  try {
    const register = async (username: string) =>
      (
        await send("/fixtures/legacy", "POST", {
          username,
          password: "password-123",
        })
      ).json();
    const a = await register("primera"),
      b = await register("segunda");
    const family = async (user: string) =>
      (
        await db.all(
          "SELECT family_id FROM app_family_members WHERE user_id=?",
          [user],
        )
      )[0].family_id;
    const f = await family(a.user.id);
    const [one, two, other, first, second, mother] = Array.from(
      { length: 6 },
      () => randomUUID(),
    );
    for (const [id, name] of [
      [one, "Alba"],
      [two, "Alba Sierra"],
      [other, "Sol"],
      [mother, "Vera"],
    ])
      await db.all("INSERT INTO people(id,name,family_id) VALUES(?,?,?)", [
        id,
        name,
        id === other ? await family(b.user.id) : f,
      ]);
    for (const id of [first, second]) {
      await db.all(
        "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES (?,?,'test','today','ready','file','audio/mp4')",
        [id, f],
      );
      await db.all(
        "INSERT INTO segments VALUES (?,?,52,60,'Mi madre es Vera.','Hablante 1')",
        [randomUUID(), id],
      );
    }
    const save = (
      personId: string | null,
      revision: number,
      token = a.token,
      label = "Hablante 1",
    ) =>
      send(
        "/conversations/" + first + "/speaker",
        "PUT",
        { label, personId, revision },
        token,
      );
    assert.equal((await save(one, 0, b.token)).status, 404);
    assert.equal((await save(other, 0)).status, 404);
    assert.equal((await save(one, 0, a.token, "Hablante 3")).status, 404);
    assert.equal((await save(one, 0)).status, 200);
    assert.equal((await save(two, 0)).status, 409);
    const read = async () => (await library(db, f)).conversations;
    assert.equal(
      (await read()).find((c) => c.id === first)?.speakers?.[0].personId,
      one,
    );
    assert.deepEqual((await read()).find((c) => c.id === second)?.speakers, []);
    await mergePeople(db, f, one, two);
    const data = await library(db, f);
    assert.equal(
      data.conversations.find((c) => c.id === first)?.speakers?.[0].personId,
      two,
    );
    const result = answerArchive(data, "¿Quién es la madre de Alba Sierra?");
    assert.match(result.text, /Vera es madre de Alba Sierra/);
    assert.equal(result.sources.length, 1);
    assert.equal((await save(null, 2)).status, 200);
    assert.equal(
      (await read()).find((c) => c.id === first)?.speakers?.[0].personId,
      null,
    );
    assert.equal((await library(db, f)).relationships?.length, 0);
  } finally {
    server.close();
    await db.close();
  }
});
