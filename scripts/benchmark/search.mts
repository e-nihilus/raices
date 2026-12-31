// Local CPU timings only. No UI, external connections or private data.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  groupMemories,
  memoryResults,
} from "../../apps/mobile/src/lib/memory-filters.ts";
import {
  createLibraryReader,
  libraryIndex,
} from "../../apps/mobile/src/lib/library-index.ts";
import { profiles, seedLibrary, type Profile } from "./library.ts";
import { summarize } from "./statistics.ts";

const output = process.argv[2];
assert(output && !process.env.DATABASE_URL && !process.env.SUPABASE_URL);
const dir = mkdtempSync(join(tmpdir(), "origins-search-"));
process.env.DATA_DIR = dir;
const { createDatabase } = await import("../../apps/server/src/db.ts");
const { library } = await import("../../apps/server/src/store.ts");

async function scenario(profile: Profile) {
  const db = createDatabase(":memory:");
  try {
    const { user, volume } = await seedLibrary(db, join(dir, profile), profile);
    const [{ id }] = await db.all("SELECT id FROM families");
    const data = await library(db, id, user);
    const { groups } = groupMemories(data.conversations);
    const query = "ferrocarril";
    const prefixes = Array.from(query, (_, i) => query.slice(0, i + 1));
    // Same title, summary and transcript scan as 2.6, for equivalent queries.
    const scan = (term: string) =>
      groups.all.filter((c) =>
        `${c.title} ${c.summary} ${c.segments.map((s) => s.text).join(" ")}`
          .toLowerCase()
          .includes(term),
      );
    const read = createLibraryReader();
    const index = read(user, data);
    const search = (term: string) =>
      memoryResults(groups, "all", term, index.matchesMemory).list;
    for (const term of prefixes) assert.deepEqual(search(term), scan(term));
    assert.equal(search(query).length, volume.corrections);
    assert.equal(search("Alias 1").length > 0, true);
    const jobs = {
      empty: () => search(""),
      scan: () => scan(query),
      first: () =>
        memoryResults(groups, "all", query, libraryIndex(data).matchesMemory),
      repeat: () => search(query),
      scanTyping: () => prefixes.map(scan),
      indexedTyping: () => {
        const fresh = libraryIndex(data);
        return prefixes.map((term) =>
          memoryResults(groups, "all", term, fresh.matchesMemory),
        );
      },
      warmTyping: () => prefixes.map(search),
    };
    const times = new Map<string, number[]>();
    for (let i = 0; i < 24; i++) {
      const entries = Object.entries(jobs);
      for (const [name, run] of i % 2 ? entries : entries.reverse()) {
        const start = performance.now();
        run();
        const ms = performance.now() - start;
        if (i >= 4) {
          const values = times.get(name) ?? [];
          values.push(Number(ms.toFixed(6)));
          times.set(name, values);
        }
      }
    }
    const metrics = Object.fromEntries(
      [...times].map(([key, values]) => [key, summarize(values)]),
    );
    console.log(profile, metrics);
    return { profile, volume, metrics };
  } finally {
    await db.close();
  }
}
try {
  const results = [];
  for (const profile of Object.keys(profiles) as Profile[])
    results.push(await scenario(profile));
  writeFileSync(
    output,
    JSON.stringify(
      {
        samples: 20,
        warmup: 4,
        keystrokes: 11,
        unit: "ms",
        node: process.version,
        platform: process.platform,
        arch: process.arch,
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
