import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { applyCorrection } from "../src/correction-apply.ts";
import { prepareCorrection } from "../src/correction-plan.ts";
import { correctionHistory } from "../src/correction-history.ts";

test("si falla el historial se revierte la corrección y sigue siendo válida la vista previa", async (t) => {
  assert(!process.env.DATABASE_URL);
  const db = createDatabase(":memory:");
  t.after(() => db.close());
  const id = randomUUID();
  await db.all(
    "INSERT INTO families(id,name,created_at) VALUES('f','Familia','2026')",
  );
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES('c','f','Verano','2026','ready','a','audio/wav')",
  );
  await db.all("INSERT INTO segments VALUES(?,'c',0,1,'Hola Rosa','Voz')", [
    id,
  ]);
  const input = {
    action: "replace",
    target: { scope: "fragment", segmentId: id },
    from: "Rosa",
    to: "Rosalía",
    kind: "transcription",
  } as const;
  const preview = await db.transaction((tx) =>
    prepareCorrection(tx, "f", input, "a", false),
  );
  assert.deepEqual(preview.conflicts, []);
  const apply = () =>
    applyCorrection(db, "f", "a", input, preview.token, "Nombre completo");
  const text = async () =>
    (await db.all("SELECT text FROM segments WHERE id=?", [id]))[0].text;
  await db.all(
    "CREATE TRIGGER reject_history BEFORE INSERT ON correction_history BEGIN SELECT RAISE(ABORT,'historial bloqueado'); END",
  );
  await assert.rejects(apply(), /historial bloqueado/);
  assert.equal(await text(), "Hola Rosa");
  assert.deepEqual(await correctionHistory(db, "f"), []);
  await db.all("DROP TRIGGER reject_history");
  await apply();
  assert.equal(await text(), "Hola Rosalía");
  assert.equal((await correctionHistory(db, "f")).length, 1);
});
