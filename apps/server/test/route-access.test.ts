import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createAccount, createSession } from "../src/auth.ts";
import { createDatabase } from "../src/db.ts";
import { createApp } from "../src/app.ts";

test("rutas de biblioteca con dos familias independientes", async (t) => {
  assert(!process.env.DATABASE_URL && !process.env.SUPABASE_URL);
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.close();
  });
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port;
  async function account(name: string) {
    const user = await createAccount(db, name, "example-pass");
    assert(user);
    const [{ family_id }] = await db.all(
      "SELECT family_id FROM app_family_members WHERE user_id=?",
      [user.id],
    );
    return {
      user: user.id,
      family: family_id,
      token: await createSession(db, user.id),
    };
  }
  const owner = await account("ana");
  const other = await account("bea");
  const conversation = randomUUID(),
    document = randomUUID(),
    person = randomUUID(),
    relative = randomUUID(),
    segment = randomUUID(),
    claim = randomUUID();
  await db.all(
    "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type,keep_audio) VALUES(?,?,'Verano',?,'ready','fixture','audio/mp4',1)",
    [conversation, owner.family, new Date().toISOString()],
  );
  await db.all(
    "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES(?,?,'Carta','other','carta.txt','text/plain','fixture',?,'ready')",
    [document, owner.family, new Date().toISOString()],
  );
  await db.all(
    "INSERT INTO people(id,name,family_id) VALUES(?,'Rosa',?),(?,'Eva',?)",
    [person, owner.family, relative, owner.family],
  );
  await db.all("INSERT INTO segments VALUES (?,?,0,5,'Recuerdo','Voz')", [
    segment,
    conversation,
  ]);
  await db.all(
    "INSERT INTO claims VALUES (?,?,?,?,'Recuerdo','Recuerdo','pending')",
    [claim, conversation, person, segment],
  );
  async function call(
    path: string,
    token?: string,
    method = "GET",
    body?: object,
  ) {
    const headers = new Headers();
    if (token) headers.set("Authorization", "Bearer " + token);
    if (body && !(body instanceof FormData))
      headers.set("Content-Type", "application/json");
    return fetch(base + path, {
      method,
      headers,
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  }

  await t.test(
    "exportación privada y limitada a la familia de la sesión",
    async () => {
      assert.equal((await call("/export")).status, 401);
      const response = await call("/export", owner.token);
      assert.equal(response.status, 200);
      assert.match(
        response.headers.get("content-disposition") ?? "",
        /origins-recuerdos\.json/,
      );
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      const data = await response.json();
      assert.equal(data.conversations[0].id, conversation);
      assert.equal(data.documents[0].id, document);
      const foreign = await call("/export", other.token);
      assert.equal(foreign.status, 200);
      const empty = await foreign.json();
      assert.deepEqual(empty.conversations, []);
      assert.deepEqual(empty.documents, []);
    },
  );

  for (const [kind, path, download] of [
    [
      "conversaciones",
      "/conversations/" + conversation + "/audio-url",
      "/audio/" + conversation,
    ],
    [
      "documentos",
      "/documents/" + document + "/file-url",
      "/document-file/" + document,
    ],
  ]) {
    await t.test(kind + " y enlaces temporales", async () => {
      assert.equal((await call(path)).status, 401);
      assert.equal((await call(path, other.token)).status, 404);
      const response = await call(path, owner.token);
      assert.equal(response.status, 200);
      const { url } = await response.json();
      assert.equal(new URL(url, base).pathname, download);
      assert.equal((await call(download)).status, 403);
    });
  }

  await t.test("personas, fuentes y resolución de coincidencias", async () => {
    for (const [path, method] of [
      ["/people/" + person + "/sources", "GET"],
      ["/people/" + person + "/distinct", "POST"],
    ]) {
      assert.equal((await call(path, undefined, method)).status, 401);
      assert.equal((await call(path, other.token, method)).status, 404);
      assert.equal((await call(path, owner.token, method)).status, 200);
    }
    const path = "/people/" + person + "/name",
      rename = { originalName: "Rosa", name: "Rosa Gil" };
    assert.equal((await call(path, other.token, "PATCH", rename)).status, 404);
    assert.equal((await call(path, owner.token, "PATCH", rename)).status, 200);
    assert.equal((await call(path, owner.token, "PATCH", rename)).status, 409);
  });

  await t.test(
    "relaciones visibles en la familia y alta idempotente",
    async () => {
      const path = "/family/relationships",
        link = { fromId: person, toId: relative, type: "madre" };
      assert.equal((await call(path, undefined, "POST", link)).status, 401);
      assert.equal((await call(path, other.token, "POST", link)).status, 404);
      assert.equal((await call(path, owner.token, "POST", link)).status, 201);
      assert.deepEqual(
        await (await call(path, owner.token, "POST", link)).json(),
        { ok: true, existing: true },
      );
    },
  );

  await t.test(
    "revisión, conflicto de edición y compatibilidad con clientes anteriores",
    async () => {
      const path = "/claims/" + claim;
      const change = { certainty: "confirmed", originalCertainty: "pending" };
      assert.equal((await call(path, undefined, "PATCH", change)).status, 401);
      assert.equal(
        (await call(path, other.token, "PATCH", change)).status,
        404,
      );
      assert.equal((await call(path, owner.token, "PATCH", {})).status, 400);
      assert.equal(
        (await call(path, owner.token, "PATCH", change)).status,
        200,
      );
      assert.equal(
        (await call(path, owner.token, "PATCH", change)).status,
        409,
      );
      assert.equal(
        (
          await call(
            "/conversations/" + conversation + "/correct",
            owner.token,
            "POST",
          )
        ).status,
        409,
      );
    },
  );

  await t.test(
    "sesión y consentimiento preceden al procesamiento de archivos",
    async () => {
      for (const path of [
        "/interview/finish",
        "/conversations",
        "/documents",
        "/review/transcribe",
        "/archive/voice/question",
        "/family/voice/speech",
      ]) {
        assert.equal((await call(path, undefined, "POST")).status, 401);
        const denied = await call(path, owner.token, "POST");
        assert.equal(denied.status, 403);
        assert.equal((await denied.json()).code, "AI_CONSENT");
      }
      assert.equal(
        (await call("/interview/speech/" + randomUUID())).status,
        403,
      );
    },
  );

  for (const { user } of [owner, other])
    await db.all(
      "INSERT INTO account_preferences(user_id,ai_consent) VALUES(?,'v1')",
      [user],
    );

  await t.test(
    "entrevista ya recibida, aislamiento de la familia y límite de archivos",
    async () => {
      const audio = new Blob(["fixture"], { type: "audio/mp4" });
      const form = new FormData();
      form.set("id", conversation);
      form.append("audio", audio, "respuesta.m4a");
      const path = "/interview/finish";
      assert.equal((await call(path, other.token, "POST", form)).status, 404);
      const ok = await call(path, owner.token, "POST", form);
      assert.equal(ok.status, 200);
      assert.deepEqual(await ok.json(), { id: conversation, status: "ready" });
      for (let i = 1; i <= 20; i++)
        form.append("audio", audio, "respuesta.m4a");
      assert.equal((await call(path, owner.token, "POST", form)).status, 413);
    },
  );

  await t.test(
    "el límite de documentos se aplica tras el consentimiento y no consume el de conversaciones",
    async () => {
      for (let i = 0; i < 10; i++) {
        const missing = await call(
          "/documents",
          owner.token,
          "POST",
          new FormData(),
        );
        assert.equal(missing.status, 400);
        assert.equal((await missing.json()).error, "Selecciona un archivo");
      }
      const limited = await call(
        "/documents",
        owner.token,
        "POST",
        new FormData(),
      );
      assert.equal(limited.status, 429);
      assert.ok(limited.headers.has("retry-after"));
      const form = new FormData();
      form.set("id", conversation);
      assert.equal(
        (await call("/conversations", owner.token, "POST", form)).status,
        200,
      );
    },
  );
});
