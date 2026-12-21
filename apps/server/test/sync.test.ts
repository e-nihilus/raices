import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.ts";
import { createDatabase } from "../src/db.ts";
import { createAccount, createSession } from "../src/auth.ts";
import { syncMessage } from "../../mobile/src/lib/sync-error.ts";

test("Sincronización · distingue sesión, red, servidor, almacenamiento y migración", () => {
  assert.match(syncMessage(401), /sesión/);
  assert.match(syncMessage(503, "SCHEMA_MISSING"), /migraciones/);
  assert.match(syncMessage(500), /HTTP 500/);
  assert.match(syncMessage(), /conexión/);
  assert.match(syncMessage(undefined, "storage"), /espacio/);
  assert.match(syncMessage(undefined, "AbortError"), /tardó/);
});

test("Sincronización · devuelve 503 sin filtrar datos y permite recuperar la biblioteca", async () => {
  const db = createDatabase(":memory:");
  const user = await createAccount(db, "pruebasincro", "prueba-local-123");
  assert.ok(user);
  const token = await createSession(db, user.id);
  const all = db.all.bind(db);
  let broken = true;
  db.all = async (sql, values) => {
    if (broken && sql.includes("interview_originals"))
      throw Object.assign(new Error("detalle privado"), { code: "42P01" });
    return all(sql, values);
  };
  const server = createApp(db).listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error();
    const get = () =>
      fetch("http://127.0.0.1:" + addr.port + "/library", {
        headers: { authorization: "Bearer " + token },
      });
    const response = await get();
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, "SCHEMA_MISSING");
    assert.doesNotMatch(JSON.stringify(body), /privado|interview_originals/);
    broken = false;
    assert.equal((await get()).status, 200);
  } finally {
    server.close();
    await db.close();
  }
});
