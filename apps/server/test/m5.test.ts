import { test } from "node:test";
import assert from "node:assert/strict";
import { compareManuscript, reviewSavings } from "@raices/shared";
import {
  initialWindow,
  voiceWindow,
  interruption,
} from "../../mobile/src/lib/interview-flow.ts";
import { randomUUID as uuid } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";
import { saveAudio, deleteAudio } from "../src/audio.ts";
import { saveDocumentFile, deleteDocumentFile } from "../src/documents.ts";

test("M5 · lectura asistida con líneas ficticias y errores de nombres y fechas", () => {
  const data = [
    {
      reference: "Ana llegó el 03/05/1901.",
      current: "Anabel llegó el 03/05/1901.",
      specialist: "Ana llegó el 03/05/1901.",
      names: ["Ana"],
      dates: ["03/05/1901"],
    },
    {
      reference: "José nació en 1920.",
      current: "Jose nació en 1928.",
      specialist: "José nació en 1928.",
      names: ["José"],
      dates: ["1920"],
    },
    {
      reference: "Luis viajó en 1946.",
      current: "Luis viajó en 1946.",
      specialist: "Luis viajó en 1946.",
      names: ["Luis"],
      dates: ["1946"],
    },
  ];
  const { current, specialist } = compareManuscript(data);
  assert.equal(current.wrongNames, 2);
  assert.equal(current.wrongDates, 1);
  assert.equal(specialist.wrongNames, 0);
  assert.equal(specialist.wrongDates, 1);
  assert.deepEqual(specialist.doubts[0].missingDates, ["1920"]);
  assert.throws(() =>
    compareManuscript([{ ...data[0], names: ["Ana María"] }]),
  );
  assert.equal(reviewSavings(12, 9, 20, 1.5), -0.5);
  console.log(
    "M5 · caracteres",
    current.characters,
    "errores",
    current.errors,
    specialist.errors,
  );
});
test("M5 · eco inicial, ausencia de nivel, pausa larga, interrupción y reanudación", () => {
  let state = initialWindow(),
    time = 0;
  function sample(db: number | undefined, pause = 8000) {
    time += 250;
    const s = voiceWindow(state, time, db, pause);
    state = s.next;
    return s.advance;
  }
  for (let n = 0; n < 2; n++) assert.equal(sample(-18), false);
  for (let n = 0; n < 40; n++) assert.equal(sample(-65), false);
  for (let n = 0; n < 4; n++) sample(-30);
  for (let n = 0; n < 30; n++) assert.equal(sample(-65), false);
  time += 12000;
  assert.equal(sample(-65), false);
  assert.equal(sample(undefined), false);
  for (let n = 0; n < 48; n++) assert.equal(sample(-60, 15000), false);
  assert.equal(sample(-25), false);
  for (let n = 0; n < 32; n++) assert.equal(sample(-65), false);
  assert.equal(sample(-65), true);
  assert.equal(interruption(4, 500, -15, true), 0);
  assert.equal(interruption(4, 1200, -15, false), 0);
  assert.equal(interruption(4, 1200, -45, true), 0);
  assert.equal(interruption(4, 1200, -15, true), 5);
});

test("M5 · restaurar originales con delegación, exclusiones y permisos revocados", async () => {
  assert.ok(!process.env.DATABASE_URL && !process.env.SUPABASE_URL);
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  const url = "http://127.0.0.1:" + addr.port;
  const root = mkdtempSync(join(tmpdir(), "origins-m5-"));
  const call = (token: string, path: string, body?: unknown) =>
    fetch(url + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const account = async (username: string) =>
    (
      await call("", "/fixtures/legacy", { username, password: "abc-test-1234" })
    ).json();
  const source = uuid(),
    turn = uuid(),
    photo = uuid(),
    hidden = uuid(),
    person = uuid(),
    base = "/legacy/" + person;
  const audioPath = "test/" + source,
    turnPath = "test/" + turn,
    photoPath = "test/" + photo;
  try {
    const owner = await account("familia1"),
      other = await account("familia2"),
      peer = await account("familia3");
    const family = (
      await db.all("SELECT family_id FROM app_family_members WHERE user_id=?", [
        owner.user.id,
      ])
    )[0].family_id;
    await db.all("UPDATE app_family_members SET family_id=? WHERE user_id=?", [
      family,
      peer.user.id,
    ]);
    const bytes = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=300:duration=1",
      "-f",
      "mp3",
      "pipe:1",
    ]);
    await saveAudio(audioPath, bytes, "audio/mpeg");
    await saveAudio(turnPath, Buffer.from("respuesta original"), "audio/webm");
    await saveDocumentFile(
      photoPath,
      Buffer.from("imagen de ensayo"),
      "image/jpeg",
    );
    await db.all("INSERT INTO people(id,name,family_id) VALUES(?,'Ana',?)", [
      person,
      family,
    ]);
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,'Testimonio','2026','ready',?,'audio/mpeg')",
      [source, family, audioPath],
    );
    await db.all(
      "INSERT INTO interview_originals VALUES(?,1,?,'audio/webm',NULL)",
      [source, turnPath],
    );
    for (const id of [photo, hidden])
      await db.all(
        "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES (?,?,?,'foto','a.jpg','image/jpeg',?,'2026','ready')",
        [
          id,
          family,
          id === hidden ? "Secreto" : "Imagen",
          id === hidden ? "missing" : photoPath,
        ],
      );
    for (const id of [source, photo, hidden])
      assert.equal(
        (
          await call(
            owner.token,
            "/media/" +
              (id === source ? "audio" : "document") +
              "/" +
              id +
              "/settings",
            {
              revision: 0,
              policy: id === hidden ? "exclude" : "include",
              tags: [],
              subjects: [person],
            },
          )
        ).status,
        200,
      );
    const edit = {
      revision: 0,
      delegate: peer.user.id,
      pieces: [source, photo],
    };
    assert.equal(
      (await call(owner.token, base, { ...edit, pieces: [hidden] })).status,
      403,
    );
    assert.equal(
      (await call(owner.token, base, { ...edit, delegate: other.user.id }))
        .status,
      404,
    );
    assert.equal(
      (await call(peer.token, base, { ...edit, delegate: null })).status,
      403,
    );
    assert.equal((await call(owner.token, base, edit)).status, 200);
    assert.equal((await call(owner.token, base, edit)).status, 409);
    const prefix = base + "/" + owner.user.id,
      path = prefix + "/1/archive";
    assert.equal((await call(other.token, path)).status, 404);
    const response = await call(peer.token, path);
    assert.equal(response.status, 200);
    const tar = Buffer.from(await response.arrayBuffer());
    const archive = join(root, "legado.tar"),
      restore = join(root, "otro-destino");
    writeFileSync(archive, tar);
    const script = fileURLToPath(
      new URL("../../../scripts/restaurar-legado.py", import.meta.url),
    );
    const proof = execFileSync("python3", [script, archive, restore])
      .toString()
      .trim();
    const raw = readFileSync(join(restore, "inventario.json"), "utf8");
    assert.ok(!raw.includes(hidden) && !raw.includes("Secreto"));
    const manifest = JSON.parse(raw);
    assert.equal(manifest.files.length, 3);
    const audio = manifest.items.find((i: { id: string }) => i.id === source);
    assert.deepEqual(readFileSync(join(restore, audio.file)), bytes);
    assert.equal(
      readFileSync(join(restore, audio.turns[0].file), "utf8"),
      "respuesta original",
    );
    assert.equal(
      (await call(peer.token, prefix + "/restored", { proof })).status,
      200,
    );
    assert.ok(
      (await (await call(owner.token, base)).json()).collections[0].restored,
    );
    const pos = tar.indexOf(bytes);
    assert.ok(pos >= 0);
    tar[pos] ^= 1;
    writeFileSync(archive, tar);
    const invalid = join(root, "invalid");
    assert.notEqual(spawnSync("python3", [script, archive, invalid]).status, 0);
    assert.ok(!existsSync(invalid));
    await call(owner.token, "/media/document/" + photo + "/settings", {
      revision: 1,
      policy: "exclude",
      tags: [],
      subjects: [],
    });
    assert.equal((await call(peer.token, path)).status, 404);
    assert.equal(
      (
        await call(owner.token, base, {
          revision: 1,
          pieces: [source],
          delegate: null,
        })
      ).status,
      200,
    );
    assert.equal((await call(peer.token, prefix + "/2/archive")).status, 404);
  } finally {
    await deleteAudio(audioPath);
    await deleteAudio(turnPath);
    await deleteDocumentFile(photoPath);
    rmSync(root, { recursive: true, force: true });
    await new Promise<void>((r) => server.close(() => r()));
    await db.close();
  }
});
