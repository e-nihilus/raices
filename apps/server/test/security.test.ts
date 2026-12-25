import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";
import { cleanAccountFiles } from "../src/account-deletion.ts";
import { createSession } from "../src/auth.ts";

const password = "una-clave-de-prueba",
  newPassword = "otra-clave-de-prueba";
async function fixture(t: import("node:test").TestContext) {
  if (process.env.DATABASE_URL || process.env.SUPABASE_URL)
    throw Error("Solo SQLite de prueba");
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    server.close();
    await db.close();
  });
  const a = server.address();
  if (!a || typeof a === "string") throw Error("Sin dirección");
  const call = (path: string, token = "", body?: object) =>
    fetch("http://127.0.0.1:" + a.port + path, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
        "user-agent": "Chrome/111 Android",
      },
      body: JSON.stringify(body),
    });
  const register = async (username: string) =>
    (await call("/fixtures/legacy", "", { username, password })).json();
  const { user, token } = await register("julio");
  const change = (action: string, data: object = {}) =>
    call("/security/change", token, { action, password, ...data });
  return { call, db, user, token, change, register };
}

test("sesiones identificables, revocación aislada, contraseña y cierre global", async (t) => {
  const { call, db, user, token, change, register } = await fixture(t);
  const extra = await createSession(db, user.id);
  const other = await register("otra");
  const revoke = (who: string, id: string) =>
    call("/security/sessions/revoke", who, { id });
  const info = await (await call("/security", token)).json();
  assert.equal(info.sessions.length, 2);
  assert.equal(info.sessions.filter((s: any) => s.current).length, 1);
  assert.ok(!JSON.stringify(info).includes(token));
  const remote = info.sessions.find((s: any) => !s.current);
  assert.equal((await revoke(other.token, remote.id)).status, 404);
  assert.equal((await revoke(token, remote.id)).status, 200);
  assert.equal((await call("/auth/me", extra)).status, 401);
  assert.equal(
    (await change("password", { password: "error-1234", newPassword })).status,
    400,
  );
  assert.equal((await change("recovery")).status,400);
  assert.equal((await change("password", { newPassword })).status, 200);
  assert.equal((await call("/auth/me", token)).status, 401);
  assert.equal(
    (await call("/auth/login", "", { username: user.username, password }))
      .status,
    401,
  );
  const login = await (
    await call("/auth/login", "", {
      username: user.username,
      password: newPassword,
    })
  ).json();
  assert.equal(
    (await (await call("/security", login.token)).json()).email,
    null,
  );
  await createSession(db, user.id);
  assert.equal((await revoke(login.token, "all")).status, 200);
  assert.equal((await call("/auth/me", login.token)).status, 401);
  assert.equal((await call("/auth/me", other.token)).status, 200);
});
test("el borrado exige confirmación y conserva familias con otros miembros", async (t) => {
  const { call, db, user, token, change, register } = await fixture(t);
  const other = await register("ana");
  const [own] = await db.all(
    "SELECT family_id FROM app_family_members WHERE user_id=?",
    [user.id],
  );
  const [shared] = await db.all(
    "SELECT family_id FROM app_family_members WHERE user_id=?",
    [other.user.id],
  );
  await db.all("INSERT INTO app_family_members VALUES(?,?)", [
    shared.family_id,
    user.id,
  ]);
  const path = own.family_id + "/" + randomUUID();
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,?,?,?,?,?)",
    [randomUUID(), own.family_id, "test", "2026", "ready", path, "audio/mp4"],
  );
  const input = { username: user.username, confirmation: "ELIMINAR" };
  assert.equal(
    (await change("delete", { ...input, confirmation: "no" })).status,
    400,
  );
  assert.equal(
    (await change("delete", { ...input, username: "ana" })).status,
    400,
  );
  assert.equal(
    (await change("delete", { ...input, password: "invalid-123" })).status,
    400,
  );
  assert.equal((await call("/auth/me", token)).status, 200);
  assert.equal((await change("delete", input)).status, 200);
  assert.equal((await call("/auth/me", token)).status, 401);
  assert.equal((await call("/auth/me", other.token)).status, 200);
  assert.deepEqual(
    (await db.all("SELECT id FROM families")).map((r) => r.id),
    [shared.family_id],
  );
  assert.equal(
    (await db.all("SELECT path FROM account_file_cleanup"))[0].path,
    path,
  );
  await cleanAccountFiles(db);
  assert.equal(
    (await db.all("SELECT path FROM account_file_cleanup")).length,
    0,
  );
});
