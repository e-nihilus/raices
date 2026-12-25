import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ageInYears, validBirthday } from "@raices/shared";
import { createDatabase } from "../src/db.ts";
import { createApp } from "../src/app.ts";
import { createAccount, createSession } from "../src/auth.ts";
import { library, mergePeople, FamilyConflict } from "../src/store.ts";

test("Cumpleaños · años cumplidos, recién nacidos, fechas futuras e imposibles", () => {
  assert.equal(ageInYears("1990-05-10", "2026-05-09"), 35);
  assert.equal(ageInYears("1990-05-10", "2026-05-10"), 36);
  assert.equal(ageInYears("2026-05-11", "2026-05-11"), 0);
  assert.equal(ageInYears("2000-02-29", "2025-02-28"), 24);
  assert.equal(ageInYears("2000-02-29", "2025-03-01"), 25);
  for (const date of [
    "1900-02-29",
    "2000-04-31",
    "0000-01-01",
    "2026-01-02",
    "2001-1-1",
  ])
    assert.equal(validBirthday(date, "2026-01-01"), false);
});

test("Cumpleaños · protege la familia, evita sobrescrituras y conserva las fechas al fusionar", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw Error();
    const account = async (name: string) => {
      const user = await createAccount(db, name, "local-test-1234");
      assert.ok(user);
      const token = await createSession(db, user.id);
      const [row] = await db.all(
        "select family_id from app_family_members where user_id=?",
        [user.id],
      );
      return { family: row.family_id, token };
    };
    const own = await account("pruebafecha"),
      other = await account("otraFamilia");
    const a = randomUUID(),
      b = randomUUID();
    for (const id of [a, b])
      await db.all("INSERT INTO people(id,name,family_id) VALUES(?,?,?)", [
        id,
        "Nora",
        own.family,
      ]);
    const save = async (
      id: string,
      date: string | null,
      previous: string | null = null,
      token = own.token,
    ) =>
      (
        await fetch(
          "http://127.0.0.1:" + address.port + "/people/" + id + "/birthday",
          {
            method: "PUT",
            headers: {
              "content-type": "application/json",
              authorization: "Bearer " + token,
            },
            body: JSON.stringify({ date, previous }),
          },
        )
      ).status;
    const birthday = "1992-02-29";
    assert.equal(await save(a, birthday, null, other.token), 404);
    assert.equal(await save(a, "2001-02-29"), 400);
    assert.equal(await save(a, "9999-12-01"), 400);
    assert.equal(await save(a, birthday), 200);
    assert.equal(await save(a, "2000-04-01"), 409);
    assert.equal((await library(db, other.family)).birthdays, undefined);
    assert.equal(await save(b, "1988-12-24"), 200);
    await assert.rejects(mergePeople(db, own.family, a, b), FamilyConflict);
    assert.deepEqual((await library(db, own.family)).birthdays, {
      [a]: birthday,
      [b]: "1988-12-24",
    });
    assert.equal(await save(b, null, "1988-12-24"), 200);
    await mergePeople(db, own.family, a, b);
    assert.deepEqual((await library(db, own.family)).birthdays, {
      [b]: birthday,
    });
  } finally {
    server.close();
    await db.close();
  }
});
