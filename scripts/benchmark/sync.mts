// Run with node --import tsx scripts/benchmark/sync.mts <new-report.json>
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { seedLibrary, profiles, type Profile } from "./library.ts";
import { summarize } from "./statistics.ts";
import {
  applySync,
  offlineRequest,
  type CachedLibrary,
} from "../../apps/mobile/src/lib/library-sync.ts";
import type { Sql } from "../../apps/server/src/db.ts";

const output = process.argv[2];
assert(
  output &&
    !process.env.DATABASE_URL &&
    !process.env.SUPABASE_URL &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY,
);
const dir = mkdtempSync(join(tmpdir(), "origins-sync-"));
process.env.DATA_DIR = dir;
const { createDatabase } = await import("../../apps/server/src/db.ts");
const { createSession } = await import("../../apps/server/src/auth.ts");
const { createApp } = await import("../../apps/server/src/app.ts");

async function scenario(profile: Profile) {
  const file = join(dir, profile + ".sqlite");
  const source = createDatabase(file);
  const { user, volume } = await seedLibrary(
    source,
    join(dir, profile),
    profile,
  ).finally(() => source.close());
  const db = createDatabase(file);
  let count = 0;
  const instrument = (sql: Sql): Sql => ({
    all: (q, p) => {
      count++;
      return sql.all(q, p);
    },
    transaction: (work) => sql.transaction((tx) => work(instrument(tx))),
    close: () => sql.close(),
  });
  const server = createApp(instrument(db)).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address !== "string");
    const token = await createSession(db, user);
    const url = "http://127.0.0.1:" + address.port + "/library";
    const samples = new Map<
      string,
      { bytes: number; ms: number; queries: number }[]
    >();
    async function read(name: string, body?: unknown) {
      count = 0;
      const start = performance.now();
      const response = await fetch(url + (body ? "/sync" : ""), {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(response.status, 200);
      const bytes = Buffer.from(await response.arrayBuffer());
      const elapsed = performance.now() - start;
      const list = samples.get(name) ?? [];
      list.push({
        bytes: bytes.length,
        ms: Number(elapsed.toFixed(3)),
        queries: count,
      });
      samples.set(name, list);
      return JSON.parse(bytes.toString());
    }
    const empty = { conversations: [], people: [], documents: [] };
    const initial = await read("initial", offlineRequest(empty));
    assert.deepEqual(initial.data, await read("initialLegacy"));
    assert.equal(initial.type, "full");
    let cache: CachedLibrary = applySync(empty, initial, "now");
    const { id } = cache.conversations.find((c) => c.title === "Recuerdo 1")!;
    const index = await read("index", { mode: "index" });
    const detail = await read("detail", {
      mode: "detail",
      collection: "conversations",
      ids: [id],
      revision: index.revision,
    });
    assert.deepEqual(detail.items, [
      initial.data.conversations.find((c: { id: string }) => c.id === id),
    ]);
    for (let i = 0; i < 20; i++) {
      const stable = await read("unchanged", offlineRequest(cache));
      assert.strictEqual(applySync(cache, stable, "now"), cache);
      await db.all("UPDATE conversations SET title=? WHERE id=?", [
        "Edición " + String(i).padStart(2, "0"),
        id,
      ]);
      const full = await read("legacy");
      const delta = await read("rename", offlineRequest(cache));
      assert.equal(delta.type, "delta");
      assert.deepEqual(Object.keys(delta.changes), ["conversations"]);
      assert.equal(delta.changes.conversations.upsert.length, 1);
      cache = applySync(cache, delta, "now");
      assert.deepEqual(
        cache,
        applySync(
          empty,
          { type: "full", revision: delta.revision, data: full },
          "now",
        ),
      );
    }
    const summary = Object.fromEntries(
      [...samples].map(([key, list]) => [
        key,
        {
          samples: list.length,
          bytes: summarize(list.map((s) => s.bytes)),
          httpMs: summarize(list.map((s) => s.ms)),
          queries: summarize(list.map((s) => s.queries)),
        },
      ]),
    );
    assert(summary.unchanged.bytes.median < 100);
    assert(summary.rename.bytes.median < summary.legacy.bytes.median);
    assert(summary.rename.queries.median <= summary.legacy.queries.median);
    return { profile, volume, summary };
  } finally {
    server.close();
    await db.close();
  }
}
try {
  const results = [];
  for (const size of Object.keys(profiles) as Profile[])
    results.push(await scenario(size));
  writeFileSync(
    output,
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        node: process.version,
        sqlite: process.versions.sqlite,
        network: "HTTP 127.0.0.1",
        database: "SQLite WAL",
        results,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
