import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "../src/db.ts";
import { createAccount, createSession } from "../src/auth.ts";
import { createApp } from "../src/app.ts";
import { budgeted, withQuota } from "../src/quota.ts";
import { processNext } from "../src/worker.ts";
import { registerPiece } from "../src/media.ts";
import { ensureFamily } from "../src/store.ts";
import { requiresAiConsent } from "@raices/shared";

async function setup(t: TestContext) {
  assert.ok(!process.env.DATABASE_URL && !process.env.SUPABASE_URL);
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    server.close();
    await db.close();
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  const { port } = address;
  async function account(name: string) {
    const user = await createAccount(db, name, "test-pass123");
    assert.ok(user);
    const token = await createSession(db, user.id);
    const call = (path: string, method: string, body?: object) =>
      fetch("http://127.0.0.1:" + port + path, {
        method,
        headers: {
          authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    return {
      id: user.id,
      sessionAudio: (body: FormData) =>
        fetch("http://127.0.0.1:" + port + "/archive/voice/question", {
          method: "POST",
          headers: { authorization: "Bearer " + token },
          body,
        }),
      call,
      post: (path: string) => call(path, "POST"),
      prefs: (value?: object) =>
        call("/preferences", value ? "PATCH" : "GET", value),
    };
  }
  return { db, a: await account("ana"), b: await account("bea") };
}

test("permiso explícito por cuenta, envío independiente y retirada", async (t) => {
  const { db, a, b } = await setup(t);
  const initial = await (await a.prefs()).json();
  assert.equal(initial.autoSend, false);
  assert.equal(initial.aiConsent, "off");
  async function checkBlocked() {
    for (const path of [
      "/conversations",
      "/documents",
      "/tree/rebuild",
      "/review/transcribe",
      "/family/voice/live-token",
      "/family/voice/preview",
      "/family/voice/speech",
      "/archive/voice/question",
      "/archive/voice/read",
      "/interview/live",
      "/interview/question",
      "/interview/turn",
      "/interview/finish",
      "/people/id/sources",
      "/claims/id/review",
      "/media/document/id/suggest",
      "/documents/id/retry",
      "/conversations/id/retry",
    ]) {
      assert.ok(requiresAiConsent("POST", path), path);
      const r = await a.post(path);
      assert.equal(r.status, 403, path);
      assert.equal((await r.json()).code, "AI_CONSENT", path);
    }
  }
  await checkBlocked();
  assert.equal(requiresAiConsent("GET", "/people/id/sources"), false);
  assert.equal((await a.prefs({ autoSend: true })).status, 403);
  assert.equal(
    (await a.prefs({ aiConsent: "v1", autoSend: true })).status,
    400,
  );
  assert.equal((await a.prefs({ aiConsent: true })).status, 400);
  assert.equal(
    (await (await a.prefs({ aiConsent: "v1" })).json()).autoSend,
    false,
  );
  assert.equal((await a.post("/documents")).status, 400);
  assert.equal((await b.post("/documents")).status, 403);
  assert.equal(
    (await (await a.prefs({ autoSend: true })).json()).autoSend,
    true,
  );
  const revoked = await (await a.prefs({ aiConsent: "off" })).json();
  assert.equal(revoked.autoSend, false);
  await checkBlocked();
  assert.equal((await a.call("/profile/voice", "DELETE")).status, 200);
  for (const path of ["/export", "/export/complete"]) {
    assert.equal((await a.call(path, "GET")).status, 200, path);
  }
  const [record] = await db.all(
    "SELECT ai_consent_at FROM account_preferences WHERE user_id=?",
    [a.id],
  );
  assert.ok(Number.isFinite(Date.parse(record.ai_consent_at)));
});

test("la retirada pausa la cola sin consumir intentos y bloquea la siguiente llamada a IA", async (t) => {
  const { a, b, db } = await setup(t);
  const family = await ensureFamily(db, a.id, "app");
  await a.prefs({ aiConsent: "v1" });
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES('c',?,'voz','2026','queued','original','audio/mpeg')",
    [family],
  );
  await registerPiece(db, "audio", "c", a.id);
  await db.all(
    "INSERT INTO processing_jobs(id,conversation_id,available_at) VALUES('job','c','2000')",
  );
  let calls = 0;
  const send = () => budgeted("voice", { usd: 0.01 }, async () => ++calls);
  await assert.rejects(
    withQuota(db, a.id, "mixed", send, [b.id]),
    /autorización/,
  );
  await withQuota(db, a.id, "job", async () => {
    await send();
    await a.prefs({ aiConsent: "off" });
    await assert.rejects(send(), /autorización/);
  });
  assert.equal(calls, 1);
  const unexpected = async (): Promise<never> => {
    throw Error("unexpected");
  };
  assert.equal(
    await processNext(db, {
      readAudio: unexpected,
      transcribe: unexpected,
      extract: unexpected,
    }),
    false,
  );
  assert.equal(
    (await db.all("SELECT attempts FROM processing_jobs"))[0].attempts,
    0,
  );
});

import { checkStagingTarget } from "../src/staging.ts";
test("preproducción exige el mismo proyecto en API y PostgreSQL con TLS", () => {
  const ref = "abcdefghijabcdefghij";
  const config = {
    ORIGINS_ENV: "staging",
    STAGING_SUPABASE_REF: ref,
    NODE_ENV: "production",
    DATABASE_SSL: "true",
    SUPABASE_URL: "https://" + ref + ".supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test",
    DATABASE_URL:
      "postgres://postgres." + ref + "@test.pooler.supabase.com/postgres",
  };
  checkStagingTarget(config);
  for (const override of [
    { DATABASE_SSL: "false" },
    { STAGING_SUPABASE_REF: "" },
    {
      DATABASE_URL:
        "postgres://postgres.other@test.pooler.supabase.com/postgres",
    },
    { SUPABASE_URL: "https://other.supabase.co" },
  ])
    assert.throws(() => checkStagingTarget({ ...config, ...override }));
});

test("La transcripción temporal requiere permiso y conserva las citas y sus tiempos", async (t) => {
  const { a } = await setup(t);
  const original = globalThis.fetch;
  const env = process.env;
  process.env = { ...env, ELEVENLABS_API_KEY: "mock" };
  t.after(() => {
    process.env = env;
  });
  let sent = 0;
  const text = "La familia se reunió en casa. ".repeat(12).trim();
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      if (String(url).startsWith("https://api.elevenlabs.io/")) {
        sent++;
        return Response.json({
          words: [{ type: "word", text, start: 1, end: 18, speaker_id: "0" }],
        });
      }
      return original(url, options);
    },
  );
  const body = new FormData();
  body.append("audio", Buffer.alloc(500).toString("base64"));
  body.append("mime", "audio/wav");
  body.append("context", "session");
  assert.equal((await a.sessionAudio(body)).status, 403);
  assert.equal(sent, 0);
  assert.equal((await a.prefs({ aiConsent: "v1" })).status, 200);
  const response = await a.sessionAudio(body);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    segments: [{ text, start: 1, end: 18 }],
  });
  assert.equal(sent, 1);
});

test("confirmar sin IA comprueba la versión y cambiar un vínculo exige revisar el parentesco vigente", async (t) => {
  const { db, a, b } = await setup(t);
  const [{ family_id: family }] = await db.all(
    "SELECT family_id FROM app_family_members WHERE user_id=?",
    [a.id],
  );
  const memory = randomUUID(),
    segment = randomUUID(),
    claim = randomUUID(),
    link = randomUUID(),
    fromId = randomUUID(),
    toId = randomUUID();
  const quote = "Ana nació en Jaén.";
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Prueba','2026','ready','a','audio/mpeg')",
    [memory, family],
  );
  await db.all("INSERT INTO segments VALUES (?,?,0,5,?,NULL)", [
    segment,
    memory,
    quote,
  ]);
  await db.all("INSERT INTO claims VALUES(?,?,NULL,?, ?,?,'pending')", [
    claim,
    memory,
    segment,
    quote,
    quote,
  ]);
  const path = "/claims/" + claim;
  const direct = {
    certainty: "confirmed",
    originalStatement: quote,
    originalQuote: quote,
    originalCertainty: "pending",
  };
  const external: string[] = [];
  const realFetch = globalThis.fetch;
  t.mock.method(
    globalThis,
    "fetch",
    (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.hostname !== "127.0.0.1") {
        external.push(url.hostname);
        throw Error("Proveedor inesperado");
      }
      return realFetch(input, init);
    },
  );
  assert.equal(
    (await a.call(path + "/review", "POST", { answer: "Sí" })).status,
    403,
  );
  assert.equal((await b.call(path, "PATCH", direct)).status, 404);
  for (const changed of [
    { originalStatement: "Otra versión" },
    { originalQuote: "Otra cita" },
    { originalCertainty: "approximate" },
  ]) {
    assert.equal(
      (await a.call(path, "PATCH", { ...direct, ...changed })).status,
      409,
    );
  }
  assert.equal((await a.call(path, "PATCH", direct)).status, 200);
  assert.equal((await a.call(path, "PATCH", direct)).status, 409);
  assert.deepEqual(external, []);
  for (const [id, name] of [
    [fromId, "Ana"],
    [toId, "Eva"],
  ]) {
    await db.all("INSERT INTO people(id,name,family_id) VALUES(?,?,?)", [
      id,
      name,
      family,
    ]);
  }
  const linked = randomUUID(),
    originalStatement = "Ana es tía de Eva.";
  await db.all("INSERT INTO claims VALUES(?,?,NULL,?,?,?,'pending')", [
    linked,
    memory,
    segment,
    quote,
    originalStatement,
  ]);
  await db.all("INSERT INTO relationships VALUES(?,?,?,?,?,?)", [
    link,
    family,
    fromId,
    toId,
    "tía",
    linked,
  ]);
  const change = {
    originalStatement,
    statement: "Ana es hermana de Eva.",
    relationshipId: link,
    relationshipType: "hermana",
  };
  const apply = (reviewedRelationship?: object) =>
    a.call("/claims/" + linked + "/review/apply", "POST", {
      ...change,
      reviewedRelationship,
    });
  assert.equal((await apply()).status, 409);
  assert.equal((await apply({ fromId, toId, type: "madre" })).status, 409);
  assert.equal(
    (await apply({ fromId: toId, toId: fromId, type: "tía" })).status,
    409,
  );
  assert.equal(
    (await db.all("SELECT type FROM relationships WHERE id=?", [link]))[0].type,
    "tía",
  );
  assert.equal(
    (await db.all("SELECT certainty FROM claims WHERE id=?", [linked]))[0]
      .certainty,
    "pending",
  );
  assert.equal((await apply({ fromId, toId, type: "tía" })).status, 200);
  assert.equal(
    (await db.all("SELECT type FROM relationships WHERE id=?", [link]))[0].type,
    "hermana",
  );
  assert.deepEqual(external, []);
});
