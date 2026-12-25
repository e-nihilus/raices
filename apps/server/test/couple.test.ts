import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  familyGraph,
  personCouples,
  uniqueFamilyLinks,
  type Library,
} from "@raices/shared";
import {
  realFamilySegments,
  realMapLayout,
} from "../../mobile/src/components/family-layout.ts";
import { treePaths } from "../../mobile/src/components/tree-paths.ts";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";

test("la elección manual prevalece sobre fuentes anteriores en ambas direcciones", () => {
  const source = {
    id: "1",
    claimId: "testimonio",
    fromId: "a",
    toId: "b",
    type: "expareja",
  };
  const manual = {
    id: "2",
    claimId: "",
    fromId: "b",
    toId: "a",
    type: "cónyuge",
  };
  for (const links of [
    [source, manual],
    [manual, source],
  ])
    assert.deepEqual(uniqueFamilyLinks(links), [manual]);
  assert.equal(source.type, "expareja");
});

test("separación y matrimonio por vínculo, sin alterar los hijos", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Sin puerto");
  const base = "http://127.0.0.1:" + address.port;
  try {
    const headers = { "content-type": "application/json", authorization: "" };
    const send = (path: string, data: unknown, method = "POST") =>
      fetch(base + path, { method, headers, body: JSON.stringify(data) });
    const account = await (
      await send("/fixtures/legacy", {
        username: "Parejas",
        password: "strong-password-123",
      })
    ).json();
    headers.authorization = "Bearer " + account.token;
    const child = (await (await send("/people", { name: "Luis" })).json()).id;
    const relative = async (id: string, name: string, type: string) => {
      const response = await send(`/people/${id}/relatives`, { name, type });
      assert.equal(response.status, 201);
      return (await response.json()).id as string;
    };
    const a = await relative(child, "Juan", "padre");
    const b = await relative(child, "Elena", "madre");
    const c = await relative(a, "Rosa", "pareja");
    const read = async () =>
      (await (await fetch(base + "/library", { headers })).json()) as Library;
    const change = async (fromId: string, toId: string, type: string) =>
      (
        await send(
          "/family/relationships/status",
          { fromId, toId, type },
          "PUT",
        )
      ).status;
    assert.equal(await change(c, b, "pareja"), 409);
    assert.equal(await change(a, randomUUID(), "pareja"), 404);
    assert.equal(
      personCouples(a, (await read()).relationships!).get(b)?.status,
      null,
    );
    assert.equal(await change(a, b, "separación"), 200);
    assert.equal(await change(c, a, "cónyuge"), 200);
    assert.equal(await change(b, a, "divorcio"), 200);
    assert.equal(await change(a, b, "madre"), 400);
    const data = await read(),
      links = data.relationships!;
    assert.equal(links.length, 4);
    assert.equal(personCouples(a, links).get(b)?.status, "divorcio");
    assert.equal(personCouples(a, links).get(c)?.status, "cónyuge");
    const graph = familyGraph(data.people, links);
    assert.deepEqual(graph.parentsByChild.get(child), new Set([a, b]));
    for (const compact of [false, true]) {
      const { positions: p } = realMapLayout(data.people, graph, compact);
      const { markers } = treePaths(realFamilySegments(graph, p));
      assert.equal(markers.length, 2);
      assert.equal(
        markers.find((m) => m.icon === "rings")?.x,
        (p[a].x + p[c].x) / 2,
      );
      assert.equal(
        markers.find((m) => m.icon === "broken")?.x,
        (p[a].x + p[b].x) / 2,
      );
    }
    assert.equal(await change(b, a, "pareja"), 200);
    assert.equal(
      personCouples(a, (await read()).relationships!).get(b)?.status,
      "pareja",
    );
  } finally {
    server.close();
    await db.close();
  }
});
