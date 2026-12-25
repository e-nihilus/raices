import sharp from "sharp";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";

test("perfiles, homónimos y solicitudes requieren consentimiento sin compartir bibliotecas", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No address");
  const base = `http://127.0.0.1:${address.port}`;
  const call = (path: string, token = "", method = "GET", body?: object) =>
    fetch(base + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  try {
    const register = async (username: string) =>
      (
        await call("/fixtures/legacy", "", "POST", {
          username,
          password: "password-123",
        })
      ).json();
    const a = await register("ana1"),
      b = await register("ana2"),
      c = await register("ana3");
    const profile = {
      firstName: "Ana",
      surname1: "García",
      surname2: "López",
      discoverable: true,
    };
    for (const user of [a, b, c])
      assert.equal(
        (await call("/profile", user.token, "PUT", profile)).status,
        200,
      );
    const matches = await (
      await call(
        `/account-search?q=${encodeURIComponent("Ana García López")}`,
        a.token,
      )
    ).json();
    assert.deepEqual(
      matches.matches.map((x: { username: string }) => x.username).sort(),
      ["ana2", "ana3"],
    );
    const [family] = await db.all(
      "SELECT family_id FROM app_family_members WHERE user_id=?",
      [a.user.id],
    );
    const person = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
      person,
      family.family_id,
      "Ana García López",
    ]);
    const invitation = {
      recipientId: b.user.id,
      personId: person,
      relationship: "hermana",
    };
    assert.equal(
      (await call("/family-links", a.token, "POST", invitation)).status,
      201,
    );
    const incoming = await (await call("/family-links", b.token)).json();
    assert.equal(incoming.requests.length, 1);
    const id = incoming.requests[0].id;
    assert.equal(
      (
        await call(`/family-links/${id}/respond`, c.token, "POST", {
          decision: "accepted",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await call(`/family-links/${id}/respond`, b.token, "POST", {
          decision: "accepted",
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await call(`/family-links/${id}/respond`, b.token, "POST", {
          decision: "accepted",
        })
      ).status,
      404,
    );
    assert.equal(
      (await (await call("/library", b.token)).json()).people.length,
      0,
    );
    const [bFamily] = await db.all(
      "SELECT family_id FROM app_family_members WHERE user_id=?",
      [b.user.id],
    );
    const [cFamily] = await db.all(
      "SELECT family_id FROM app_family_members WHERE user_id=?",
      [c.user.id],
    );
    const cPerson = randomUUID(),
      grandmother = randomUUID();
    await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
      cPerson,
      bFamily.family_id,
      "Ana García López",
    ]);
    await db.all(
      "INSERT INTO people(id,family_id,name,candidate_ids) VALUES(?,?,?,?)",
      [grandmother, cFamily.family_id, "Abuela", '["private-id"]'],
    );
    assert.equal(
      (
        await call(`/shared-tree/people/${grandmother}`, c.token, "PUT", {
          shared: true,
        })
      ).status,
      200,
    );
    assert.equal(
      (await (await call("/shared-tree", a.token)).json()).people.length,
      0,
    );
    assert.equal(
      (
        await call("/family-links", b.token, "POST", {
          recipientId: c.user.id,
          personId: cPerson,
          relationship: "hermana",
        })
      ).status,
      201,
    );
    assert.equal(
      (await (await call("/shared-tree", a.token)).json()).people.length,
      0,
    );
    const cRequests = await (await call("/family-links", c.token)).json();
    assert.equal(
      (
        await call(
          `/family-links/${cRequests.requests[0].id}/respond`,
          c.token,
          "POST",
          { decision: "accepted" },
        )
      ).status,
      200,
    );
    const shared = await (await call("/shared-tree", a.token)).json();
    assert.equal(shared.people[0].name, "Abuela");
    assert.deepEqual(shared.people[0].candidateIds, []);
    assert.equal(
      (
        await call(`/shared-tree/people/${grandmother}`, a.token, "PUT", {
          shared: false,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await call(`/shared-tree/people/${grandmother}`, c.token, "PUT", {
          shared: false,
        })
      ).status,
      200,
    );
    assert.equal(
      (await (await call("/shared-tree", a.token)).json()).people.length,
      0,
    );
    await call("/profile", b.token, "PUT", { ...profile, discoverable: false });
    assert.equal(
      (await (await call("/account-search?q=ana2", a.token)).json()).matches
        .length,
      0,
    );
    const network = async (token: string) =>
      (await (await call("/family-links/network", token)).json()).accounts;
    assert.deepEqual(await network(a.token), ["ana2", "ana3"]);
    const revoke = "/family-links/" + id + "/revoke";
    assert.equal(
      (await call(revoke, c.token, "POST", { status: "accepted" })).status,
      409,
    );
    assert.equal(
      (await call(revoke, b.token, "POST", { status: "pending" })).status,
      409,
    );
    assert.equal(
      (await call(revoke, a.token, "POST", { status: "accepted" })).status,
      200,
    );
    assert.deepEqual(await network(a.token), []);
    assert.deepEqual(await network(c.token), ["ana2"]);
    const short = { firstName: "Ana", surname1: "López" };
    assert.equal(
      (await (await call("/profile", a.token, "PUT", short)).json()).profile
        .discoverable,
      true,
    );
    const lookup = "/account-search?q=" + encodeURIComponent("Ana López");
    assert.equal(
      (await (await call(lookup, b.token)).json()).matches[0].name,
      "Ana López",
    );
    assert.equal(
      (
        await call("/profile/visibility", a.token, "PATCH", {
          discoverable: false,
        })
      ).status,
      200,
    );
    assert.equal(
      (await (await call(lookup, b.token)).json()).matches.length,
      0,
    );
    const upload = async (bytes: Uint8Array) => {
      const form = new FormData();
      form.append(
        "photo",
        new Blob([new Uint8Array(bytes)], { type: "image/png" }),
        "test.png",
      );
      return fetch(base + "/profile/avatar", {
        method: "PUT",
        headers: { authorization: "Bearer " + a.token },
        body: form,
      });
    };
    assert.equal((await upload(new Uint8Array([0, 1, 2]))).status, 400);
    const image = await sharp({
      create: { width: 12, height: 24, channels: 3, background: "#246" },
    })
      .png()
      .toBuffer();
    assert.equal((await upload(image)).status, 200);
    const photo = async (token: string) =>
      (await (await call("/profile/avatar", token)).json()).jpeg;
    assert.equal(await photo(b.token), null);
    const meta = await sharp(
      Buffer.from(await photo(a.token), "base64"),
    ).metadata();
    assert.equal(meta.width, 320);
    assert.equal(meta.height, 320);
    assert.equal(meta.format, "jpeg");
    await call("/profile/avatar", a.token, "DELETE");
    assert.equal(await photo(a.token), null);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  }
});
