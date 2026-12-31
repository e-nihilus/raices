import { libraryIndex } from "../../apps/mobile/src/lib/library-index.ts";
import express from "express";
import { measureWeb } from "./web.mts";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { familyGraph, type Library, type StorageReport } from "@raices/shared";
import {
  groupMemories,
  memoryResults,
} from "../../apps/mobile/src/lib/memory-filters.ts";
import type { Sql } from "../../apps/server/src/db.ts";
import { profiles, seedLibrary, type Profile } from "./library.ts";

const profile = process.argv[2] as Profile;
assert(Object.hasOwn(profiles, profile));
assert(
  !process.env.DATABASE_URL &&
    !process.env.SUPABASE_URL &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY,
);
const dir = mkdtempSync(join(tmpdir(), "origins-benchmark-"));
process.env.DATA_DIR = dir;

const sql = { count: 0, ms: 0 };
function instrument(db: Sql): Sql {
  return {
    async all(query, values) {
      const start = performance.now();
      const rows = await db.all(query, values);
      sql.count++;
      sql.ms += performance.now() - start;
      return rows;
    },
    transaction: (work) => db.transaction((tx) => work(instrument(tx))),
    close: () => db.close(),
  };
}
const ms = (start: number) => Number((performance.now() - start).toFixed(3));

async function scenario() {
  const { createDatabase } = await import("../../apps/server/src/db.ts");
  const { createSession } = await import("../../apps/server/src/auth.ts");
  const { createApp } = await import("../../apps/server/src/app.ts");
  const file = join(dir, "test.sqlite");
  const setup = createDatabase(file);
  async function prepare() {
    try {
      const { user, volume } = await seedLibrary(setup, dir, profile);
      const token = await createSession(setup, user);
      assert.deepEqual(await setup.all("PRAGMA foreign_key_check"), []);
      return { user, volume, token };
    } finally {
      await setup.close();
    }
  }
  const { user, volume: v, token } = await prepare();
  const databaseBytes = statSync(file).size;
  const db = instrument(createDatabase(file));
  const webRoot = process.argv[3];
  const app = express();
  if (webRoot) {
    app.use("/web", express.static(webRoot));
    app.get(["/web/memories", "/web/"], (_req, res) =>
      res.sendFile(join(webRoot, "index.html")),
    );
  }
  app.use(createApp(db));
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    const base = "http://127.0.0.1:" + address.port;
    async function request(path: string) {
      const response = await fetch(base + path, {
        headers: { Authorization: "Bearer " + token },
        redirect: "error",
      });
      assert.equal(response.status, 200, path);
      return Buffer.from(await response.arrayBuffer());
    }
    await db.all("PRAGMA shrink_memory");
    async function measure() {
      sql.count = sql.ms = 0;
      const start = performance.now();
      const body = await request("/library");
      const httpMs = ms(start);
      const queries = sql.count,
        sqlMs = Number(sql.ms.toFixed(3));
      const data: Library = JSON.parse(body.toString());
      const groups = groupMemories(data.conversations).groups;
      const readyMs = ms(start);
      const search = performance.now();
      const matches = memoryResults(
        groups,
        "all",
        "ferrocarril",
        libraryIndex(data).matchesMemory,
      ).list;
      const searchMs = ms(search);
      const tree = performance.now();
      const graph = familyGraph(data.people, data.relationships ?? []);
      const graphMs = ms(tree);
      const storage = performance.now();
      const inventory: StorageReport = JSON.parse(
        (await request("/storage")).toString(),
      );
      const inventoryMs = ms(storage);
      assert.equal(data.people.length, v.people);
      assert.equal(data.conversations.length, v.memories);
      assert.equal(data.relationships?.length, v.links);
      assert.equal(graph.parentsByChild.size, v.links);
      assert.equal(graph.inconsistentPeople.length, 0);
      assert.equal(data.documents?.length, v.documents);
      assert.equal(
        data.documents?.filter(
          (d) =>
            d.originalText &&
            d.text !== d.originalText &&
            d.claims.length === 1,
        ).length,
        v.documents,
      );
      assert.equal(
        data.conversations.flatMap((c) => c.segments).length,
        v.segments,
      );
      assert.equal(
        data.conversations.filter((c) => c.duration === 1800).length,
        v.longAudio,
      );
      assert.equal(
        data.conversations.filter((c) => c.media?.policy === "exclude").length,
        v.excluded,
      );
      assert.equal(
        data.conversations.filter((c) =>
          c.events[0]?.claimIds.includes(c.claims[0].id),
        ).length,
        v.events,
      );
      assert.equal(matches.length, v.corrections);
      for (const c of matches) {
        assert.equal(c.segments[0].originalText, "Llegamos al pueblo.");
        assert.equal(c.claims[0].originalQuote, c.segments[0].originalText);
        assert.equal(c.summaryHistory?.length, 1);
      }
      assert.equal(inventory.files.length, v.memories + v.documents);
      assert.equal(
        inventory.files.filter((f) => f.excluded).length,
        v.excluded,
      );
      assert.equal(
        inventory.files.reduce((sum, f) => sum + (f.size ?? 0), 0),
        v.audioBytes + v.documentBytes,
      );
      const hash = (value: unknown) =>
        createHash("sha256").update(JSON.stringify(value)).digest("hex");
      const integrity = {
        ids: hash([
          data.people.map((p) => p.id),
          data.conversations.map((c) => c.id),
          data.documents?.map((d) => d.id),
          data.relationships?.map((r) => r.id),
        ]),
        permissions: hash(
          [...data.conversations, ...(data.documents ?? [])].map((item) => [
            item.id,
            item.media,
          ]),
        ),
        sources: hash([
          data.conversations.map((c) => [
            c.segments,
            c.claims,
            c.summaryHistory,
          ]),
          data.documents?.map((d) => [d.originalText, d.claims]),
        ]),
        search: hash(matches.map((c) => c.id)),
        graph: hash(
          [...graph.parentsByChild].map(([child, parents]) => [
            child,
            [...parents],
          ]),
        ),
      };
      const digest = createHash("sha256")
        .update(body)
        .update(JSON.stringify(inventory.files))
        .digest("hex");
      return {
        digest,
        integrity,
        bytes: body.length,
        queries,
        httpMs,
        sqlMs,
        readyMs,
        searchMs,
        graphMs,
        inventoryMs,
      };
    }
    const cold = await measure();
    const warm = await measure();
    assert.equal(cold.digest, warm.digest);
    assert.deepEqual(cold.integrity, warm.integrity);
    const journey = process.argv[4];
    if (journey === "poll")
      await db.all(
        "UPDATE conversations SET status='transcribing' WHERE id=(SELECT id FROM conversations ORDER BY created_at DESC LIMIT 1)",
      );
    const ui = webRoot
      ? await measureWeb(base, token, user, v.memories, v.corrections, journey)
      : undefined;
    const web =
      ui && !ui.journey
        ? { chromium: ui.chromium, cold: ui.cold!, warm: ui.warm! }
        : undefined;
    return {
      profile,
      volume: v,
      databaseBytes,
      cold,
      warm,
      web,
      journey: ui?.journey ? ui : undefined,
    };
  } finally {
    server.close();
    await db.close();
  }
}
export type Scenario = Awaited<ReturnType<typeof scenario>>;
try {
  console.log(JSON.stringify(await scenario()));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
