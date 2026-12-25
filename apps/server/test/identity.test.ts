import test from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "../src/db.ts";
import { createApp } from "../src/app.ts";
import { createAccount, createSession } from "../src/auth.ts";
async function fixture(t: import("node:test").TestContext) {
  if (process.env.DATABASE_URL || process.env.SUPABASE_URL)
    throw Error("SQLite only");
  const cfg = {
    AUTH_EMAIL_FROM: "origin@example.org",
    RESEND_API_KEY: "fake",
    GOOGLE_AUTH_ENABLED: "true",
    GOOGLE_CLIENT_ID: "test",
    GOOGLE_CLIENT_SECRET: "test",
    GOOGLE_REDIRECT_URI: "https://api.example.org/auth/google/callback",
  };
  const old = { ...process.env };
  Object.assign(process.env, cfg);
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const a = server.address();
  if (!a || typeof a === "string") throw Error();
  const url = "http://127.0.0.1:" + a.port;
  const real = global.fetch;
  let otp = "",
    count = 0;
  const profile = {
    email: "ana@example.org",
    sub: "subject",
    email_verified: true,
  };
  global.fetch = async (input, init) => {
    if (input === "https://api.resend.com/emails") {
      otp = JSON.parse(String(init?.body)).text.match(/\d{8}/)[0];
      count++;
      return Response.json({ id: "mock" });
    }
    if (input === "https://oauth2.googleapis.com/token")
      return Response.json({ access_token: "test" });
    if (input === "https://openidconnect.googleapis.com/v1/userinfo")
      return Response.json(profile);
    throw Error("unexpected network");
  };
  t.after(async () => {
    global.fetch = real;
    for (const k of Object.keys(cfg)) {
      if (old[k] === undefined) delete process.env[k];
      else process.env[k] = old[k];
    }
    server.close();
    await db.close();
  });
  const call = (path: string, data?: object, token = "") =>
    real(url + path, {
      method: data ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify(data),
      redirect: "manual",
    });
  return { db, call, profile, otp: () => otp, count: () => count };
}
const password = "pass-test-123",
  email = "ana@example.org",
  google = { code: "mock", verifier: "a".repeat(64) };
test("alta y recuperación por correo sin credenciales de Google", async (t) => {
  const { db, call, otp, count } = await fixture(t);
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.GOOGLE_REDIRECT_URI;
  delete process.env.GOOGLE_AUTH_ENABLED;
  assert.equal(
    (await call("/auth/register", { username: "ana", password })).status,
    400,
  );
  assert.equal(
    (await call("/auth/email", { email, purpose: "register" })).status,
    200,
  );
  const code = otp();
  const registered = await call("/auth/register", {
    email: email.toUpperCase(),
    password,
    code,
  });
  assert.equal(registered.status, 201);
  const { token, user } = await registered.json();
  assert.ok(!JSON.stringify(user).includes("ana"));
  assert.equal(
    (await call("/auth/register", { email, password, code })).status,
    400,
  );
  assert.equal(
    (await call("/auth/login", { username: email, password })).status,
    200,
  );

  await call("/auth/email", { email: "other@example.org", purpose: "recover" });
  assert.equal(count(), 1);
  await call("/auth/email", { email, purpose: "recover" });
  await call("/auth/email", { email, purpose: "recover" });
  assert.equal(count(), 2);
  const fresh = otp();
  assert.ok(
    !(await db.all("SELECT digest FROM email_challenges"))[0].digest.includes(
      fresh,
    ),
  );
  const reset = () =>
    call("/auth/recover", { email, code: fresh, newPassword: "new-pass123" });
  assert.deepEqual(
    (await Promise.all([reset(), reset()])).map((r) => r.status).sort(),
    [200, 400],
  );
  assert.equal((await call("/auth/me", undefined, token)).status, 401);
  assert.equal(
    (await call("/auth/login", { username: email, password: "new-pass123" }))
      .status,
    200,
  );
});
test("cuenta antigua verifica su correo y exige contraseña y coincidencia para vincular Google", async (t) => {
  const { db, call, profile, otp } = await fixture(t);
  const user = await createAccount(db, "ana", password);
  const token = await createSession(db, user!.id);
  const link = (body: object) =>
    call("/security/link", { email, password, ...body }, token);
  assert.equal((await link({ action: "send" })).status, 200);
  assert.equal((await link({ action: "verify", code: otp() })).status, 200);
  assert.equal(
    (await link({ action: "google", ...google, password: "wrong-pass" }))
      .status,
    400,
  );
  assert.equal((await call("/auth/google", google)).status, 409);
  profile.email = "other@example.org";
  assert.equal((await link({ action: "google", ...google })).status, 409);
  profile.email = email;
  assert.equal((await link({ action: "google", ...google })).status, 200);
  assert.equal(
    (await (await call("/auth/google", google)).json()).user.id,
    user!.id,
  );
  assert.equal(
    (await call("/auth/login", { username: "ana", password })).status,
    200,
  );
});
test("Google requiere identidad verificada y conserva el mismo árbol", async (t) => {
  const { call, profile } = await fixture(t);
  profile.email_verified = false;
  assert.equal((await call("/auth/google", google)).status, 400);
  profile.email_verified = true;
  const first = await (await call("/auth/google", google)).json();
  assert.ok(first.token);
  assert.equal(
    (await (await call("/auth/google", google)).json()).user.id,
    first.user.id,
  );
  assert.equal(
    (await call("/auth/login", { username: email, password })).status,
    401,
  );
});
test("caducidad y límite persistente de intentos", async (t) => {
  const { call, db, otp } = await fixture(t);
  await call("/auth/email", { email, purpose: "register" });
  const submit = (code: string) =>
    call("/auth/register", { email, password, code });
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await submit(otp() === "11111111" ? "11111112" : "11111111")).status,
      400,
    );
  assert.equal((await submit(otp())).status, 400);
  await db.all("UPDATE email_challenges SET attempts=0, issued_at=0");
  assert.equal((await submit(otp())).status, 400);
});

test("Google permanece oculto incluso con credenciales y una cuenta vinculada", async (t) => {
  const { call } = await fixture(t);
  const { token } = await (await call("/auth/google", google)).json();
  delete process.env.GOOGLE_AUTH_ENABLED;
  assert.deepEqual(await (await call("/auth/options")).json(), {
    google: false,
  });
  const info = await (await call("/security", undefined, token)).json();
  assert.equal(info.google, false);
  assert.equal(info.googleReady, false);
  assert.equal(info.email, email);
  assert.equal((await call("/auth/google/start")).status, 404);
  assert.equal((await call("/auth/google/callback")).status, 404);
  assert.equal((await call("/auth/google", google)).status, 404);
  assert.equal(
    (
      await call(
        "/security/link",
        { action: "google", password, ...google },
        token,
      )
    ).status,
    404,
  );
  process.env.GOOGLE_AUTH_ENABLED = "true";
  assert.equal((await call("/auth/google", google)).status, 200);
});
