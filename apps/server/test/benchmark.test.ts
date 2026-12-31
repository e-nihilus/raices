import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createDatabase } from "../src/db.ts";
import { seedLibrary } from "../../../scripts/benchmark/library.ts";

test("el banco pequeño conserva originales, permisos y WAV reproducibles de 30 minutos", async () => {
  assert(!process.env.DATABASE_URL);
  const dir = mkdtempSync(join(tmpdir(), "origins-fixture-"));
  const db = createDatabase(":memory:");
  try {
    const { volume } = await seedLibrary(db, dir, "small");
    assert.deepEqual(volume, {
      memories: 10,
      people: 20,
      links: 19,
      events: 10,
      longAudio: 1,
      seconds: 2340,
      audioBytes: 37440440,
      segments: 234,
      documents: 2,
      documentBytes: 36,
      corrections: 2,
      excluded: 1,
    });
    const [long] = await db.all(
      "SELECT audio_path FROM conversations WHERE duration=1800",
    );
    const path = join(dir, "audio", long.audio_path);
    assert.equal(statSync(path).size, 28800044);
    // Seek near the end to validate the file, not just its declared length.
    const decoded = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-ss",
      "1799",
      "-i",
      path,
      "-f",
      "s16le",
      "pipe:1",
    ]);
    assert.equal(decoded.length, 16000);
    assert.deepEqual(decoded, Buffer.alloc(16000));
    assert.equal(
      (await db.all("SELECT id FROM media_permissions WHERE policy='exclude'"))
        .length,
      1,
    );
    assert.equal(
      (
        await db.all(
          "SELECT s.id FROM segments s JOIN source_segments o ON o.id=s.id WHERE o.text<>s.text",
        )
      ).length,
      2,
    );
    assert.deepEqual(await db.all("PRAGMA foreign_key_check"), []);
  } finally {
    await db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
