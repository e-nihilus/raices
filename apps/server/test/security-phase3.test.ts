import test from "node:test";
import assert from "node:assert/strict";
import { rootCertificates } from "node:tls";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createDatabase } from "../src/db.ts";
import { budgeted, withQuota, QuotaError } from "../src/quota.ts";
import { postgresOptions } from "../src/transport.ts";
import { processNext } from "../src/worker.ts";
import { ensureFamily } from "../src/store.ts";
import { revocationQueue } from "../../mobile/src/lib/revocation-queue.ts";
import { apiEndpoint } from "../../mobile/src/lib/api-endpoint.js";

test("transporte de distribución y desarrollo local", () => {
  for (const url of [
    "",
    "http://localhost",
    "http://192.168.1.1",
    "https://secret@api.example.org",
  ])
    assert.throws(() => apiEndpoint(url, false, false));
  assert.equal(
    apiEndpoint("https://api.example.org/", false, false),
    "https://api.example.org",
  );
  assert.equal(
    apiEndpoint("http://localhost:3000", true, false),
    "http://localhost:3000",
  );
  assert.throws(() => apiEndpoint("http://api.example.org", true, false));
  const pg = "postgres://db.example.org/db",
    ca = () => rootCertificates[0];
  assert.throws(() => postgresOptions(pg, true, false, ca));
  assert.throws(() =>
    postgresOptions(pg + "?sslmode=no-verify", true, true, ca),
  );
  assert.throws(() =>
    postgresOptions(pg, true, true, () => "-----BEGIN CERTIFICATE-----\nbad"),
  );
  assert.equal(
    postgresOptions(pg, true, true, ca).ssl?.rejectUnauthorized,
    true,
  );
});

test("sin conexión, reinicio, respuesta fallida y reconexión", async () => {
  const entries = new Map<string, string>();
  const store = {
    keys: async () => [...entries.keys()],
    save: async (k: string, v: string) => {
      entries.set(k, v);
    },
    read: async (k: string) => entries.get(k) ?? null,
    remove: async (k: string) => {
      entries.delete(k);
    },
  };
  const offline = revocationQueue(store, async () => {
    throw Error("offline");
  });
  await offline.enqueue("old", "proof");
  await offline.flush();
  assert.ok(offline.status());
  let sent = 0;
  const restarted = revocationQueue(store, async (proof) => {
    assert.equal(proof, "proof");
    return ++sent > 1;
  });
  await restarted.flush();
  assert.ok(restarted.status());
  await Promise.all([restarted.flush(), restarted.flush()]);
  assert.equal(sent, 2);
  assert.equal(entries.size, 0);
  assert.equal(restarted.status(), false);
});

test("dos réplicas comparten reservas, concurrencia, coste y deduplicación", async (t) => {
  assert.ok(!process.env.DATABASE_URL);
  const dir = mkdtempSync(join(tmpdir(), "origins-quota-"));
  const [a, b] = [1, 2].map(() => createDatabase(join(dir, "test.db")));
  for (const id of ["u","v","w"]) await allowAi(a,id);
  const env = process.env;
  process.env = { ...env, AI_ACCOUNT_CONCURRENCY: "1", AI_GLOBAL_CALLS: "2" };
  t.after(async () => {
    process.env = env;
    await a.close();
    await b.close();
    rmSync(dir, { recursive: true });
  });
  let release!: () => void,
    started!: () => void,
    sent = 0;
  const block = new Promise<void>((r) => {
      release = r;
    }),
    ready = new Promise<void>((r) => {
      started = r;
    });
  const run = (db: typeof a, user: string, id: string) =>
    withQuota(db, user, id, () =>
      budgeted(
        "voice",
        { usd: 1, seconds: 50 },
        async () => {
          sent++;
          if (id === "first") {
            started();
            await block;
          }
          if (id === "failed") throw Error("provider");
        },
        () => ({ usd: 0.1, seconds: 10 }),
      ),
    );
  await assert.rejects(run(a, "u", "failed"), /provider/);
  const first = run(a, "u", "first");
  await ready;
  await assert.rejects(run(b, "u", "second"), QuotaError);
  await run(b, "v", "second");
  release();
  await first;
  await assert.rejects(run(b, "u", "first"), { duplicate: true });
  await assert.rejects(run(b, "w", "third"), QuotaError);
  assert.equal(sent, 3);
  const [row] = await b.all(
    "SELECT SUM(micros) AS cost,SUM(seconds) AS duration FROM ai_reservations",
  );
  assert.equal(row.cost, 200000);
  assert.equal(row.duration, 20);
  await a.all("UPDATE ai_reservations SET period=0");
  await run(b, "w", "third");
});

test("el límite de minutos conserva el audio y aplaza sin consumir intentos", async (t) => {
  assert.ok(!process.env.DATABASE_URL);
  const db = createDatabase(":memory:");
  t.after(() => db.close());
  const family = await ensureFamily(db, "demo");
  await allowAi(db, family);
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES('c',?,'voz','2026','queued','original','audio/mpeg')",
    [family],
  );
  await db.all(
    "INSERT INTO processing_jobs(id,conversation_id,available_at) VALUES('job','c','2000')",
  );
  let sent = 0;
  const provider = {
    readAudio: async () => Buffer.from("mock"),
    transcribe: async () =>
      budgeted("voice", { usd: 1, seconds: 20000 }, async () => {
        sent++;
        return [];
      }),
    extract: async () => {
      throw Error("unexpected");
    },
  };
  assert.ok(await processNext(db, provider));
  assert.equal(await processNext(db, provider), false);
  assert.equal(sent, 0);
  const [job] = await db.all("SELECT * FROM processing_jobs");
  assert.equal(job.status, "queued");
  assert.equal(job.attempts, 0);
  assert.ok(Date.parse(job.available_at) > Date.now());
  assert.match(job.error, /Límite de IA/);
  assert.equal(
    (await db.all("SELECT audio_path FROM conversations"))[0].audio_path,
    "original",
  );
});

test("TLS aborta ante un servidor que presenta un certificado sin confianza", async (t) => {
  const { createServer, connect } = await import("node:tls");
  const { execFileSync } = await import("node:child_process");
  const { readFileSync } = await import("node:fs");
  const dir = mkdtempSync(join(tmpdir(), "origins-tls-"));
  t.after(() => rmSync(dir, { recursive: true }));
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-keyout",
      "key.pem",
      "-out",
      "cert.pem",
    ],
    { cwd: dir, stdio: "ignore" },
  );
  const server = createServer({
    key: readFileSync(join(dir, "key.pem")),
    cert: readFileSync(join(dir, "cert.pem")),
  });
  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const { ssl } = postgresOptions(
    "postgres://localhost/db",
    true,
    true,
    () => rootCertificates[0],
  );
  await assert.rejects(
    new Promise<void>((resolve, reject) => {
      const socket = connect(
        {
          ...ssl,
          host: "127.0.0.1",
          port: address.port,
          servername: "localhost",
        },
        () => {
          socket.end();
          resolve();
        },
      );
      socket.on("error", reject);
    }),
    { code: "DEPTH_ZERO_SELF_SIGNED_CERT" },
  );
});

test("al reanudar la extracción no se vuelve a enviar ni a cobrar la transcripción", async (t) => {
  assert.ok(!process.env.DATABASE_URL);
  const db = createDatabase(":memory:");
  const env = process.env;
  process.env = { ...env, AI_ACCOUNT_CALLS: "1" };
  t.after(() => {
    process.env = env;
    return db.close();
  });
  const family = await ensureFamily(db, "demo");
  await allowAi(db, family);
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES('c',?,'voz','2026','queued','original','audio/mpeg')",
    [family],
  );
  await db.all(
    "INSERT INTO processing_jobs(id,conversation_id,available_at) VALUES('job','c','2000')",
  );
  let calls = 0,
    extractions = 0;
  const provider = {
    readAudio: async () => Buffer.from("mock"),
    transcribe: async () =>
      budgeted("voice", { usd: 0.1, seconds: 10 }, async () => {
        calls++;
        return [
          { id: "s", start: 0, end: 10, text: "Mi familia", speaker: "A" },
        ];
      }),
    extract: async () =>
      budgeted("facts", { usd: 0.05 }, async () => {
        extractions++;
        return {
          people: [],
          claims: [],
          relationships: [],
          events: [],
          summary: "Mi familia",
        };
      }),
  };
  await processNext(db, provider);
  assert.equal(extractions, 0);
  assert.equal((await db.all("SELECT * FROM audio_progress")).length, 1);
  process.env.AI_ACCOUNT_CALLS = "2";
  await db.all("UPDATE processing_jobs SET available_at='2001'");
  await processNext(db, provider);
  assert.equal(calls, 1);
  assert.equal(extractions, 1);
  assert.equal(
    (await db.all("SELECT status FROM conversations"))[0].status,
    "ready",
  );
  assert.equal((await db.all("SELECT * FROM ai_reservations")).length, 2);
});

async function allowAi(db: ReturnType<typeof createDatabase>, id:string) {
  await db.all("INSERT INTO app_users VALUES(?,?,?,'test','2026')",[id,id,id]);
  await db.all("INSERT INTO account_preferences(user_id,ai_consent) VALUES(?,'v1')",[id]);
}
