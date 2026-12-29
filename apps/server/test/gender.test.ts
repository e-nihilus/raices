import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { createApp } from "../src/app.ts";
import { createAccount, createSession } from "../src/auth.ts";
import { library, mergePeople, FamilyConflict } from "../src/store.ts";

import { familyGraph, type Relationship } from "@raices/shared";
import {
  inferredGender,
  kinshipLabels,
} from "../../mobile/src/components/family-kinship.ts";

test("el género automático usa solo el sujeto de vínculos válidos y admite correcciones", () => {
  const people = ["a", "b", "c", "d"].map((id) => ({
    id,
    name: id,
    aliases: [],
    candidateIds: [],
  }));
  const links: Relationship[] = [
    ["a", "b", "madre"],
    ["b", "c", "padre"],
    ["c", "d", "novia"],
  ].map(([fromId, toId, type], i) => ({
    id: String(i),
    claimId: "",
    fromId,
    toId,
    type,
  }));
  const graph = familyGraph(people, links);
  assert.equal(inferredGender("c", links, graph), "female");
  assert.equal(inferredGender("d", links, graph), undefined);
  assert.equal(kinshipLabels("a", links, graph).get("c"), "nieta");
  assert.equal(
    kinshipLabels("a", links, graph, { c: "male" }).get("c"),
    "nieto",
  );
  assert.equal(
    kinshipLabels("b", links, graph, { c: "male" }).get("c"),
    "hijo",
  );
  for (const c of ["unspecified", "nonbinary"] as const)
    assert.equal(kinshipLabels("a", links, graph, { c }).get("c"), "nieto/a");
  assert.equal(kinshipLabels("a", links, graph).get("c"), "nieta");
  const conflict = [
    ...links,
    { id: "4", claimId: "", fromId: "c", toId: "b", type: "hijo" },
  ];
  assert.equal(
    inferredGender("c", conflict, familyGraph(people, conflict)),
    undefined,
  );
  assert.equal(inferredGender("c", [], familyGraph(people, [])), undefined);
});

test("el género opcional se guarda por familia, se puede borrar y se conserva al unir fichas", async () => {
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
      gender: string | null,
      previous: string | null = null,
      token = own.token,
    ) =>
      (
        await fetch(
          "http://127.0.0.1:" + address.port + "/people/" + id + "/gender",
          {
            method: "PUT",
            headers: {
              "content-type": "application/json",
              authorization: "Bearer " + token,
            },
            body: JSON.stringify({ gender, previous }),
          },
        )
      ).status;

    assert.equal(await save(a, "male", null, other.token), 404);
    assert.equal(await save(a, "invalid"), 400);
    assert.equal(await save(a, "female"), 200);
    assert.deepEqual((await library(db, own.family)).genderOverrides, {
      [a]: "female",
    });
    assert.equal((await library(db, other.family)).genderOverrides, undefined);
    assert.equal(await save(a, "male"), 409);
    assert.equal(await save(a, "male", "female"), 200);
    assert.equal(await save(b, "nonbinary"), 200);
    await assert.rejects(mergePeople(db, own.family, a, b), FamilyConflict);
    assert.equal(await save(b, null, "nonbinary"), 200);
    await mergePeople(db, own.family, a, b);
    assert.deepEqual((await library(db, own.family)).genderOverrides, {
      [b]: "male",
    });
    assert.equal(await save(b, "unspecified", "male"), 200);
    assert.deepEqual((await library(db, own.family)).genderOverrides, {
      [b]: "unspecified",
    });
    assert.equal(await save(b, null, "unspecified"), 200);
    assert.equal((await library(db, own.family)).genderOverrides, undefined);
  } finally {
    server.close();
    await db.close();
  }
});
