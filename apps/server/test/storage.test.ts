import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ArchivePlan, StorageReport } from "@raices/shared";

test("almacenamiento y exportación protegen a cada familia, permisos y respuestas originales", async (t) => {
  if (process.env.DATABASE_URL || process.env.SUPABASE_URL)
    throw Error("SQLite only");
  const dir = await mkdtemp(join(tmpdir(), "origins-export-"));
  process.env.DATA_DIR = dir;
  const { createDatabase } = await import("../src/db.ts");
  const { createApp } = await import("../src/app.ts");
  const { saveAudio } = await import("../src/audio.ts");
  const { saveDocumentFile } = await import("../src/documents.ts");
  const { createAccount, createSession } = await import("../src/auth.ts");
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  t.after(async () => {
    server.close();
    await db.close();
    await rm(dir, { recursive: true, force: true });
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  const a = await createAccount(db, "ana", "example-pass"),
    b = await createAccount(db, "bea", "example-pass");
  const token = await createSession(db, a!.id),
    other = await createSession(db, b!.id);
  const get = (path: string, auth = token) =>
    fetch("http://127.0.0.1:" + addr.port + path, {
      headers: { Authorization: "Bearer " + auth },
    });
  const [{ family_id: family }] = await db.all(
    "SELECT family_id FROM app_family_members WHERE user_id=?",
    [a!.id],
  );
  const id = randomUUID(),
    doc = randomUUID();
  const audio = family + "/" + id,
    answer = family + "/" + randomUUID(),
    pdf = family + "/" + doc;
  await saveAudio(audio, Buffer.from("mix"), "audio/webm");
  await saveAudio(answer, Buffer.from("reply"), "audio/mp4");
  await saveDocumentFile(pdf, Buffer.from("%PDF-test"), "application/pdf");
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Reservada','2026','ready',?,'audio/webm')",
    [id, family, audio],
  );
  await db.all(
    "INSERT INTO interview_originals(conversation_id,position,audio_path,mime_type) VALUES(?,1,?,'audio/mp4')",
    [id, answer],
  );
  await db.all(
    "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at) VALUES(?,?,'Acta','pdf','acta.pdf','application/pdf',?,'2026')",
    [doc, family, pdf],
  );
  await db.all(
    "INSERT INTO media_permissions(id,conversation_id,manager) VALUES(?,?,?)",
    ["audio:" + id, id, a!.id],
  );
  assert.equal((await get("/storage", "")).status, 401);
  const clock = Date.now;
  const now = clock();
  const timer = t.mock.method(Date, "now", () => now);
  const links: string[] = [];
  try {
    for (const [path, content] of [
      [`/conversations/${id}/audio-url`, "mix"],
      [`/conversations/${id}/audio-url?position=1`, "reply"],
      [`/documents/${doc}/file-url`, "%PDF-test"],
    ]) {
      assert.equal((await get(path, other)).status, 404);
      assert.equal((await get(path, "")).status, 401);
      const response = await get(path);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      const { url } = await response.json();
      const expires = new URL(url, response.url).searchParams.get("expires");
      assert.equal(Number(expires), now + 600_000);
      const file = await get(url, "");
      assert.match(file.headers.get("cache-control") ?? "", /no-store/);
      assert.equal(await file.text(), content);
      if (path.includes("/audio-url")) {
        const part = await fetch(file.url, { headers: { Range: "bytes=1-2" } });
        assert.equal(part.status, 206);
        assert.equal(part.headers.get("accept-ranges"), "bytes");
        assert.equal(
          part.headers.get("content-range"),
          `bytes 1-2/${content.length}`,
        );
        assert.equal(await part.text(), content.slice(1, 3));
        const outside = await fetch(file.url, {
          headers: { Range: "bytes=999-" },
        });
        assert.equal(outside.status, 416);
      }
      links.push(url);
    }
    timer.mock.mockImplementation(() => now + 600_000);
    for (const url of links) assert.equal((await get(url, "")).status, 403);
  } finally {
    timer.mock.restore();
  }
  const report: StorageReport = await (await get("/storage")).json();
  assert.deepEqual(
    report.files.map((f) => f.size),
    [5, 3, 9],
  );
  const plan: ArchivePlan = await (await get("/export/complete")).json();
  assert.equal(plan.stamp, report.stamp);
  assert.equal(plan.files.length, 3);
  assert.doesNotMatch(
    JSON.stringify(plan),
    /password_hash|token_hash|audio_path|storage_path|example-pass/,
  );
  assert.deepEqual((await (await get("/storage", other)).json()).files, []);
  for (const f of plan.files) {
    assert.equal((await get(f.url, other)).status, 404);
    assert.equal((await get(f.url, "")).status, 401);
    assert.equal(
      await (await get(f.url)).text(),
      { audio: "mix", answer: "reply", document: "%PDF-test" }[f.kind],
    );
  }
  await db.all(
    "UPDATE media_permissions SET policy='exclude',revision=1 WHERE conversation_id=?",
    [id],
  );
  const limited: ArchivePlan = await (await get("/export/complete")).json();
  assert.notEqual(limited.stamp, plan.stamp);
  assert.equal(limited.excluded, 1);
  assert.equal(limited.data.limited, true);
  assert.equal(limited.files.length, 1);
  assert.doesNotMatch(JSON.stringify(limited), /Reservada/);
  for (const f of plan.files.filter((f) => f.kind !== "document"))
    assert.equal((await get(f.url)).status, 404);
});
