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
  assert.equal((await change("recovery")).status, 400);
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
  const conversation = randomUUID();
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,?,?,?,?,?)",
    [conversation, own.family_id, "test", "2026", "ready", path, "audio/mp4"],
  );
  const answer = own.family_id + "/" + randomUUID();
  const document = own.family_id + "/" + randomUUID();
  await db.all(
    "INSERT INTO interview_originals(conversation_id,position,audio_path,mime_type) VALUES(?,1,?,'audio/mp4')",
    [conversation, answer],
  );
  await db.all(
    "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at) VALUES(?,?,'test','pdf','test.pdf','application/pdf',?,'2026')",
    [randomUUID(), own.family_id, document],
  );
  const person = randomUUID();
  await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,'test')", [
    person,
    shared.family_id,
  ]);
  await db.all(
    "INSERT INTO voice_profiles VALUES(?,?,?,'owner','test','fiction','1','2026')",
    [shared.family_id, user.id, person],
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
  assert.deepEqual(
    (await db.all("SELECT path FROM account_file_cleanup"))
      .map((row) => row.path)
      .sort(),
    [path, answer, document].sort(),
  );
  assert.equal((await db.all("SELECT user_id FROM voice_profiles")).length, 0);
  await cleanAccountFiles(db);
  assert.equal(
    (await db.all("SELECT path FROM account_file_cleanup")).length,
    0,
  );
});

test("una baja confirmada se distingue de una sesión revocada incluso en otro dispositivo", async (t) => {
  const { call, db, token, user, change, register } = await fixture(t);
  const watch = async (session: string) =>
    (await call("/security/deletion-receipt", session, {})).json();
  const deleted = async (receipt: string) =>
    (await (await call("/auth/deletion-status", "", { receipt })).json())
      .deleted;
  const second = await createSession(db, user.id);
  const a = await watch(token);
  assert.equal(a.user, user.id);
  assert.equal((await watch(second)).receipt, a.receipt);
  const b = await watch((await register("ana")).token);
  assert.equal((await call("/auth/logout", second, {})).status, 200);
  assert.equal(await deleted(a.receipt), false);
  assert.equal(
    (
      await change("delete", {
        username: user.username,
        confirmation: "ELIMINAR",
      })
    ).status,
    200,
  );
  assert.equal(await deleted(a.receipt), true);
  assert.equal(await deleted(b.receipt), false);
  assert.equal(await deleted(randomUUID()), false);
});

test("una revocación diferida e idempotente solo cierra la sesión original",async t=>{
  const {db,user,token,call}=await fixture(t);
  const {revocationProof}=await import("../src/auth.ts");
  await db.all("DELETE FROM session_revocations");
  assert.equal((await call("/auth/me",token)).status,200);
  const fresh=await createSession(db,user.id);
  const proof=revocationProof(token);
  assert.equal((await call("/auth/me",proof)).status,401);
  for(let i=0;i<2;i++)assert.equal((await call("/auth/revoke","",{proof})).status,200);
  assert.equal((await call("/auth/me",token)).status,401);
  assert.equal((await call("/auth/me",fresh)).status,200);
  assert.equal((await db.all("SELECT * FROM session_revocations")).length,1);
});

test("cuota HTTP por cuenta bajo una misma IP antes de generar voz",async t=>{
  const {call,token,register}=await fixture(t);
  const other=await register("otra");
  const original=globalThis.fetch;
  let sent=0;
  t.mock.method(globalThis,"fetch",async (url:string,options:RequestInit)=>{
    if(String(url).startsWith("https://api.elevenlabs.io/")){
      sent++;
      return new Response("mock");
    }
    return original(url,options);
  });
  const env=process.env;
  process.env={...env,AI_ACCOUNT_CALLS:"1",ELEVENLABS_API_KEY:"mock"};
  t.after(()=>{process.env=env});
  const read=(key:string)=>call("/archive/voice/read",key,{text:"Hola"});
  assert.equal((await read(token)).status,200);
  const denied=await read(token);
  assert.equal(denied.status,429);
  assert.ok(Number(denied.headers.get("retry-after"))>0);
  const result=await denied.json();
  assert.equal(result.code,"AI_QUOTA");
  assert.ok(Date.parse(result.retryAt)>Date.now());
  assert.equal((await read(other.token)).status,200);
  assert.equal(sent,2);
});

test("una excepción privada no aparece en la respuesta ni en los registros de la API",async t=>{
  const {call,token}=await fixture(t);
  const original=globalThis.fetch;
  const marker="contenido-sintetico-privado";
  const logs:unknown[][]=[];
  for(const method of ["error","warn","info","log"] as const)
    t.mock.method(console,method,(...args:unknown[])=>{logs.push(args)});
  const env=process.env;
  process.env={...env,ELEVENLABS_API_KEY:"mock"};
  t.after(()=>{process.env=env});
  t.mock.method(globalThis,"fetch",async (url:string,options:RequestInit)=>{
    if(String(url).startsWith("https://api.elevenlabs.io/"))throw Error(marker+" "+token);
    return original(url,options);
  });
  const result=await call("/archive/voice/read",token,{text:marker});
  assert.equal(result.status,500);
  const {inspect}=await import("node:util");
  const output=await result.text()+inspect(logs,{depth:null});
  assert.ok(logs.length>0);
  assert.ok(!output.includes(marker)&&!output.includes(token));
});
