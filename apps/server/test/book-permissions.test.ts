import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { authorizeBook, BookConflict } from "../src/book-permissions.ts";

test("los permisos del libro se guardan juntos sin sobrescribir etiquetas, responsables o exclusiones", async (t) => {
  assert(!process.env.DATABASE_URL);
  const { createDatabase } = await import("../src/db.ts");
  const { createAccount } = await import("../src/auth.ts");
  const db = createDatabase(":memory:");
  t.after(() => db.close());
  const user = await createAccount(db, "ana", "example-pass");
  assert(user);
  const [{ family_id: f }] = await db.all(
    "SELECT family_id FROM app_family_members WHERE user_id=?",
    [user.id],
  );
  const audio = { id: randomUUID(), revision: null, kind: "audio" } as const;
  const doc = { id: randomUUID(), revision: 0, kind: "document" } as const;
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Voz','2026','ready','file','audio/webm')",
    [audio.id, f],
  );
  await db.all(
    "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES(?,?,'Foto','foto','a.jpg','image/jpeg','file','2026','ready')",
    [doc.id, f],
  );
  const tags = JSON.stringify(["playa"]),
    subjects = JSON.stringify([randomUUID()]);
  await db.all(
    "INSERT INTO media_permissions(id,document_id,manager,tags,subjects) VALUES(?,?,?,?,?)",
    ["document:" + doc.id, doc.id, user.id, tags, subjects],
  );
  const both = [audio, doc];
  await assert.rejects(
    authorizeBook(db, f, user.id, [audio, { ...doc, revision: 1 }]),
    BookConflict,
  );
  await assert.rejects(authorizeBook(db, f, "other", both), BookConflict);
  await assert.rejects(authorizeBook(db, "other", user.id, both), BookConflict);
  await db.all("UPDATE media_permissions SET policy='exclude'");
  await assert.rejects(authorizeBook(db, f, user.id, both), BookConflict);
  assert.equal((await db.all("SELECT * FROM media_permissions")).length, 1);
  await db.all("UPDATE media_permissions SET policy='archive'");
  await authorizeBook(db, f, user.id, both);
  const saved = await db.all("SELECT * FROM media_permissions");
  assert.equal(saved.length, 2);
  assert(
    saved.every(
      (r) =>
        r.manager === user.id && r.revision === 1 && r.policy === "include",
    ),
  );
  const row = saved.find((r) => r.document_id === doc.id)!;
  assert.equal(row.tags, tags);
  assert.equal(row.subjects, subjects);
});
