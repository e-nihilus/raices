import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createDatabase } from "../src/db.ts";
import { createAccount, createSession } from "../src/auth.ts";
import { createApp } from "../src/app.ts";
import { processNext } from "../src/worker.ts";
import {
  bestSpeaker,
  recognizeOwner,
  embeddings,
} from "../src/voice-profiles.ts";

test("voice matching requires a clear winner above the threshold", () => {
  const match = (...scores: number[]) =>
    bestSpeaker(
      [1, 0],
      new Map(scores.map((s, i) => [String(i), [s, Math.sqrt(1 - s * s)]])),
    );
  assert.equal(match(), undefined);
  assert.equal(match(0.59), undefined);
  assert.equal(match(0.85, 0.76), undefined);
  assert.equal(match(0.44, 0.8), "1");
});

async function setup() {
  if (process.env.DATABASE_URL || process.env.SUPABASE_URL)
    throw Error("SQLite only");
  const db = createDatabase(":memory:");
  const owner = (await createAccount(db, "monica", "test-pass123"))!;
  const other = (await createAccount(db, "paulina", "test-pass123"))!;
  const token = await createSession(db, owner.id),
    second = await createSession(db, other.id);
  const person = randomUUID();
  const family = (
    await db.all("SELECT family_id FROM app_family_members WHERE user_id=?", [
      owner.id,
    ])
  )[0].family_id;
  await db.all("INSERT INTO people(id,name,family_id) VALUES(?,'Mónica',?)", [
    person,
    family,
  ]);
  await db.all("INSERT INTO family_reference_people VALUES(?,?,?)", [
    family,
    owner.id,
    person,
  ]);
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  const call = (
    auth: string,
    init: RequestInit = {},
    path = "/profile/voice",
  ) =>
    fetch("http://127.0.0.1:" + address.port + path, {
      ...init,
      headers: { authorization: "Bearer " + auth, ...init.headers },
    });
  return {
    db,
    owner,
    other,
    token,
    second,
    person,
    family,
    call,
    close: async () => {
      server.close();
      await db.close();
    },
  };
}

test("disabled without a key, private status and authenticated deletion", async (t) => {
  delete process.env.VOICE_PROFILE_KEY;
  const { token, call, close } = await setup();
  t.after(close);
  assert.equal((await call("")).status, 401);
  assert.equal((await (await call(token)).json()).available, false);
  assert.equal((await call(token, { method: "POST" })).status, 503);
  assert.equal((await call(token, { method: "DELETE" })).status, 200);
});

test(
  "CAMPPlus registration, worker, isolation, correction and removal",
  { skip: !process.env.VOICE_TEST_SAMPLE || !process.env.VOICE_TEST_MIX },
  async (t) => {
    process.env.VOICE_PROFILE_KEY = randomBytes(32).toString("hex");
    const { db, owner, other, token, second, person, family, call, close } =
      await setup();
    t.after(close);
    const sample = readFileSync(process.env.VOICE_TEST_SAMPLE!);
    const mix = readFileSync(process.env.VOICE_TEST_MIX!);
    const enroll = (auth: string, consent = "owner", id = person) => {
      const body = new FormData();
      body.append("audio", new Blob([sample]), "sample.m4a");
      body.append("personId", id);
      body.append("consent", consent);
      return call(auth, { method: "POST", body });
    };
    const silence = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=16000:cl=mono",
      "-t",
      "16",
      "-f",
      "wav",
      "pipe:1",
    ]);
    assert.deepEqual(await embeddings(silence, [null]), [null]);
    assert.equal((await enroll(second)).status, 403);
    assert.equal((await enroll(token, "no")).status, 400);
    assert.equal((await enroll(token, "owner", randomUUID())).status, 403);
    assert.equal((await enroll(token)).status, 200);
    const [row] = await db.all("SELECT * FROM voice_profiles");
    assert.ok(!row.encrypted.includes("["));
    assert.equal((await enroll(token)).status, 200);
    const rows = await db.all("SELECT * FROM voice_profiles");
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].version, row.version);
    assert.equal((await (await call(second)).json()).personId, null);
    await call(second, { method: "DELETE" });
    assert.deepEqual(await (await call(token)).json(), {
      available: true,
      compatible: true,
      personId: person,
    });
    const segments = [
      {
        id: randomUUID(),
        speaker: "Hablante 1",
        start: 0,
        end: 8.3,
        text: "Mi padre caminaba.",
      },
      {
        id: randomUUID(),
        speaker: "Hablante 2",
        start: 8.4,
        end: 15.4,
        text: "En mi pueblo.",
      },
    ];
    assert.equal(
      await recognizeOwner(db, family, other.id, segments, async () =>
        assert.fail(),
      ),
      undefined,
    );
    assert.equal(
      await recognizeOwner(
        db,
        family,
        owner.id,
        [{ ...segments[0], end: 2 }],
        async () => assert.fail(),
      ),
      undefined,
    );
    const id = randomUUID();
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Voces','2026','queued','local','audio/webm')",
      [id, family],
    );
    await db.all(
      "INSERT INTO media_permissions(id,conversation_id,manager) VALUES(?,?,?)",
      ["audio:" + id, id, owner.id],
    );
    await db.all(
      "INSERT INTO processing_jobs(id,conversation_id,available_at) VALUES(?,?,'2020')",
      [randomUUID(), id],
    );
    await db.all("INSERT INTO account_preferences(user_id,ai_consent) VALUES(?,'v1')",[owner.id]);
    let identity;
    await processNext(db, {
      readAudio: async () => mix,
      transcribe: async () => segments,
      extract: async (_s, _p, _r, _style, voice) => {
        identity = voice;
        return {
          summary: "Prueba",
          people: [],
          claims: [],
          relationships: [],
          events: [],
        };
      },
    });
    assert.deepEqual(identity, { name: "Mónica", label: "Hablante 2" });
    const assignments = await db.all("SELECT * FROM conversation_speakers");
    assert.equal(assignments.length, 1);
    assert.equal(assignments[0].person_id, person);
    assert.equal(assignments[0].speaker, "Hablante 2");
    assert.equal(
      (
        await call(
          token,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              label: "Hablante 2",
              revision: 1,
              personId: null,
            }),
          },
          "/conversations/" + id + "/speaker",
        )
      ).status,
      200,
    );
    await db.all("UPDATE voice_profiles SET encrypted='invalid'");
    await assert.rejects(
      recognizeOwner(db, family, owner.id, segments, async () => mix),
    );
    assert.equal((await call(token, { method: "DELETE" })).status, 200);
    assert.equal((await db.all("SELECT * FROM voice_profiles")).length, 0);
    assert.equal(
      await recognizeOwner(db, family, owner.id, segments, async () =>
        assert.fail(),
      ),
      undefined,
    );
    assert.equal(
      (await db.all("SELECT * FROM conversation_speakers"))[0].revision,
      2,
    );
  },
);
