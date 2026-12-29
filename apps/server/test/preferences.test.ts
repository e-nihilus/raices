import test from "node:test";
import assert from "node:assert/strict";
import { defaultPreferences } from "@raices/shared";
import { createDatabase } from "../src/db.ts";
import { createAccount, createSession } from "../src/auth.ts";
import { createApp } from "../src/app.ts";
test("preferencias privadas, parciales y validadas por cuenta", async (t) => {
  if (process.env.DATABASE_URL || process.env.SUPABASE_URL)
    throw Error("SQLite only");
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  t.after(async () => {
    server.close();
    await db.close();
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  const call = (token: string, input?: object) =>
    fetch("http://127.0.0.1:" + address.port + "/preferences", {
      headers: {
        authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      method: input ? "PATCH" : "GET",
      body: JSON.stringify(input),
    });
  const a = await createAccount(db, "ana", "test-pass123"),
    b = await createAccount(db, "bea", "test-pass123");
  const one = await createSession(db, a!.id),
    two = await createSession(db, b!.id);
  assert.equal((await call("")).status, 401);
  assert.deepEqual(await (await call(one)).json(), defaultPreferences);
  for (const invalid of [
    {},
    { silenceSeconds: 0 },
    { autoSend: "false" },
    { user_id: b!.id },
    { summaryStyle: "custom" },
    { inferredNames: 0 },
  ])
    assert.equal((await call(one, invalid)).status, 400);
  const changes = {
    keepAudio: false,
    autoSend: false,
    recordingMode: "interview",
    silenceSeconds: 15,
  };
  assert.equal((await call(one, changes)).status, 200);
  const tree = { treeView: "fit", inferredNames: false, kinshipLabels: false };
  await Promise.all([call(one, tree), call(one, { summaryStyle: "brief" })]);
  assert.deepEqual(await (await call(await createSession(db, a!.id))).json(), {
    aiConsent:"off",
    ...changes,
    ...tree,
    summaryStyle: "brief",
  });
  assert.deepEqual(await (await call(two)).json(), defaultPreferences);
  assert.deepEqual(
    await (await call(one, defaultPreferences)).json(),
    defaultPreferences,
  );
  await db.all("DELETE FROM app_users WHERE id=?", [a!.id]);
  assert.equal(
    (await db.all("SELECT user_id FROM account_preferences")).length,
    0,
  );
});
