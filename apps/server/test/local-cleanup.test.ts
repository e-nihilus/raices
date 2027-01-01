import test from "node:test";
import assert from "node:assert/strict";
import {
  localCleanup,
  deferralsKey,
  questionsKey,
  archiveHistoryKey,
  decisionsKey,
  mapKey,
  chapterPrefix,
  planPrefix,
  draftKey,
  takeKey,
  libraryKey,
  isExport,
  watchPrefix,
} from "../../mobile/src/lib/local-cleanup.ts";

function fixture() {
  const values = new Map<string, string>();
  const files = new Set<string>();
  const locks = new Set(["A", "B"]);
  for (const user of locks) {
    const clips = [1, 2, 3].map((i) => ({ uri: user + "/answer" + i }));
    for (const clip of clips) files.add(clip.uri);
    const conversations = ["ready", "local"].map((status) => ({
      status,
      audioUri: user + "/" + status,
    }));
    for (const c of conversations) files.add(c.audioUri);
    values.set(
      libraryKey(user),
      JSON.stringify({ conversations, documents: [{ title: "prueba" }] }),
    );
    values.set(
      draftKey(user),
      JSON.stringify({ id: user, clips, history: ["prueba"] }),
    );
    values.set("origins-favorites-v1/" + user, '["recuerdo"]');
    values.set(questionsKey(user), "[]");
    values.set(archiveHistoryKey(user), "[]");
    values.set(decisionsKey(user), "[]");
    values.set(mapKey(user), "{}");
    values.set(chapterPrefix(user) + "test", "{}");
    values.set(planPrefix(user) + "test", "{}");
    values.set(deferralsKey(user), '["dato"]');
    values.set("origins-skipped-v1/" + user, "[]");
    values.set("origins-playback-v1/" + user + "/r/mix", "12");
    values.set("origins-history-pilot-v1/" + user + "/1", "{}");
    values.set(watchPrefix + user, "receipt-" + user);
  }
  values.set("origins-device-v1", "{}");
  const storage = {
    async getItem(k: string) {
      return values.get(k) ?? null;
    },
    async setItem(k: string, v: string) {
      values.set(k, v);
    },
    async removeItem(k: string) {
      values.delete(k);
    },
    async getAllKeys() {
      return [...values.keys()];
    },
  };
  const boot = (fail = "") =>
    localCleanup(
      storage,
      async (path) => {
        if (path === fail) throw Error("interrupted");
        files.delete(path);
      },
      async (user) => {
        locks.delete(user);
      },
    );
  return { values, files, locks, boot };
}

test("baja interrumpida y reanudada sin sesión, sin borrar otra cuenta", async () => {
  const { values, files, locks, boot } = fixture();
  const cleanup = boot("A/answer2");
  await assert.rejects(
    cleanup.erase("A", async () => {}),
    /interrupted/,
  );
  await assert.rejects(cleanup.write("A", libraryKey("A"), "{}"));
  assert.equal(await boot().recover(async () => false), true);
  assert.deepEqual(
    [...files],
    ["B/answer1", "B/answer2", "B/answer3", "B/ready", "B/local"],
  );
  assert.deepEqual([...locks], ["B"]);
  assert.equal(values.size, 15);
  assert(values.has(archiveHistoryKey("B")));
  assert(values.has(mapKey("B")));
  assert(!values.has(mapKey("A")));
  assert(values.has(decisionsKey("B")));
  assert(!values.has(archiveHistoryKey("A")));
  assert(!values.has(decisionsKey("A")));
  assert(values.has(chapterPrefix("B") + "test"));
  assert(values.has(planPrefix("B") + "test"));
  assert(!values.has(chapterPrefix("A") + "test"));
  assert(!values.has(planPrefix("A") + "test"));
  assert(values.has(questionsKey("B")));
  assert(!values.has(questionsKey("A")));
  assert(values.has(deferralsKey("B")));
  assert(!values.has(deferralsKey("A")));
  assert(values.has("origins-playback-v1/B/r/mix"));
  assert(!values.has("origins-playback-v1/A/r/mix"));
  assert(values.has("origins-favorites-v1/B"));
  assert(!values.has("origins-favorites-v1/A"));
  assert(values.has(draftKey("B")) && values.has("origins-device-v1"));
});

test("un rechazo o una caducidad conserva originales y permite nuevas escrituras", async () => {
  const { values, files, boot } = fixture();
  const cleanup = boot();
  const before = new Map(values);
  await assert.rejects(
    cleanup.erase("A", async () => {
      throw Error("rejected");
    }),
  );
  await cleanup.recover(async () => false);
  assert.deepEqual(values, before);
  assert.equal(files.size, 10);
  await cleanup.write("A", "origins-skipped-v1/A", "[1]");
});

test("baja remota o respuesta perdida solo limpia tras confirmación", async () => {
  const { values, files, boot } = fixture();
  await boot().recover(async (receipt) => receipt === "receipt-A");
  assert(!values.has(libraryKey("A")) && !values.has(draftKey("A")));
  assert.equal(files.size, 5);
});

test("tres respuestas, limpieza interrumpida y nuevo borrador independiente", async () => {
  const { values, files, boot } = fixture();
  const { clips } = JSON.parse(values.get(draftKey("A"))!);
  await assert.rejects(boot("A/answer2").finish("A", "A", clips));
  const next = JSON.stringify({ id: "next", clips: [] });
  values.set(draftKey("A"), next);
  await boot().recover(async () => false);
  assert.equal(values.get(draftKey("A")), next);
  assert.equal(files.size, 7);
  assert(files.has("A/local"));
});

test("la limpieza de caché reconoce solo nombres de exportación propios", () => {
  for (const name of [
    "origins-recuerdos.json",
    "origins-6ab5a552-e126-4bbd-904d-297599113d71.html",
    "origins-legado-123.tar",
    "origins-source-456",
    "origins-123.zip",
    "origins-6ab5a552-e126-4bbd-904d-297599113d71.json",
  ])
    assert(isExport(name));
  for (const name of [
    "familia.zip",
    "origins-prueba.json",
    "recording-123.m4a",
    "origins-123.m4a",
    "origins-recuerdos.json.bak",
  ])
    assert(!isExport(name));
});

test("una baja espera la última escritura y bloquea escrituras tardías", async () => {
  const { values, files, boot } = fixture();
  const cleanup = boot();
  files.add("A/last");
  const draft = {
    id: "A",
    clips: [...JSON.parse(values.get(draftKey("A"))!).clips, { uri: "A/last" }],
  };
  const write = cleanup.write("A", draftKey("A"), JSON.stringify(draft));
  const erase = cleanup.erase("A", async () => {
    assert.equal(JSON.parse(values.get(draftKey("A"))!).clips.length, 4);
    await assert.rejects(cleanup.write("A", draftKey("A"), "{}"));
  });
  await Promise.all([write, erase]);
  assert(!files.has("A/last"));
});

test("la exportación ZIP cifrada permite recuperar el archivo completo solo con su contraseña", async () => {
  const { encryptExport, loadZip } =
    await import("../../mobile/src/lib/encrypted-export.ts");
  const {
    ZipReader,
    Uint8ArrayReader,
    Uint8ArrayWriter,
    ZipWriter,
    TextReader,
  } = await loadZip();
  const inner = new ZipWriter(new Uint8ArrayWriter(), {
    level: 0,
    useWebWorkers: false,
  });
  await inner.add(
    "recuerdos.json",
    new TextReader("recuerdo privado ficticio"),
  );
  const bytes = await inner.close();
  const output: Uint8Array[] = [];
  const pass = "frase de prueba ficticia";
  await encryptExport(
    new ReadableStream({
      start(c) {
        c.enqueue(bytes);
        c.close();
      },
    }),
    new WritableStream({
      write(chunk) {
        output.push(chunk);
      },
    }),
    pass,
    () => {},
  );
  const archive = Buffer.concat(output);
  assert(!archive.includes("recuerdo privado ficticio"));
  const reader = new ZipReader(new Uint8ArrayReader(archive), {
    useWebWorkers: false,
  });
  const [entry] = await reader.getEntries();
  assert(entry && !entry.directory && entry.encrypted);
  await assert.rejects(
    entry.getData(new Uint8ArrayWriter(), { password: "incorrecta" }),
  );
  assert.deepEqual(
    await entry.getData(new Uint8ArrayWriter(), {
      password: pass,
      checkSignature: true,
    }),
    bytes,
  );
  await reader.close();
});

test("una referencia compartida se conserva hasta que su último propietario la retire", async () => {
  const { values, files, boot } = fixture();
  values.set(
    libraryKey("B"),
    JSON.stringify({ conversations: [{ audioUri: "A/local" }] }),
  );
  await boot().erase("A", async () => {});
  assert(files.has("A/local"));
});

test("la limpieza solo reconoce rutas relativas de audio administrado", async () => {
  const { isManagedAudio } =
    await import("../../mobile/src/lib/local-cleanup.ts");
  const file = "6ab5a552-e126-4bbd-904d-297599113d71.m4a";
  for (const name of [
    file,
    "Audio/recording-" + file,
    "ExpoAudio/recording-" + file,
  ])
    assert(isManagedAudio(name));
  for (const name of [
    "../" + file,
    "Audio/../../" + file,
    "secreto.txt",
    "notas.m4a",
  ])
    assert(!isManagedAudio(name));
});

test("descartar una toma respeta bibliotecas, entrevistas y operaciones pendientes de ambas cuentas", async () => {
  const { values, files, boot } = fixture();
  const shared = ["A/local", "B/local", "B/answer1", "shared"];
  files.add("shared");
  files.add("idb:mine");
  values.set(
    takeKey("B"),
    JSON.stringify({ user: "B", id: "other", clips: [{ uri: "shared" }] }),
  );
  values.set(
    takeKey("A"),
    JSON.stringify({
      user: "A",
      id: "mine",
      clips: [...shared, "idb:mine"].map((uri) => ({ uri })),
    }),
  );
  await assert.rejects(boot().finishTake("A", "other"), /cambiado/);
  await assert.rejects(boot("idb:mine").finishTake("A", "mine"), /interrupted/);
  assert(values.has(takeKey("A")));
  await boot().finishTake("A", "mine");
  assert(!values.has(takeKey("A")));
  assert(values.has(takeKey("B")));
  assert(!files.has("idb:mine"));
  for (const path of shared) assert(files.has(path));
});

test("el descarte rechaza una copia web de otra toma o el audio privado de otra cuenta", async () => {
  const { values, files, boot } = fixture();
  for (const uri of ["idb:other", "origins-v1:B:other"]) {
    files.add(uri);
    values.set(
      takeKey("A"),
      JSON.stringify({ user: "A", id: "mine", clips: [{ uri }] }),
    );
    await assert.rejects(boot().finishTake("A", "mine"), /otra/);
    assert(files.has(uri));
  }
});

test("la baja retira también las copias pendientes propias", async () => {
  const { values, files, boot } = fixture();
  for (const user of ["A", "B"]) {
    files.add("idb:" + user);
    values.set(
      takeKey(user),
      JSON.stringify({ user, id: user, clips: [{ uri: "idb:" + user }] }),
    );
  }
  await boot().erase("A", async () => {});
  assert(!files.has("idb:A"));
  assert(!values.has(takeKey("A")));
  assert(files.has("idb:B"));
  assert(values.has(takeKey("B")));
});

test("borrar la copia web de A cierra la sesión sin dar de baja la cuenta ni tocar B", async () => {
  const { boot, files, values, locks } = fixture();
  const cleanup = boot();
  const originalB = values.get(libraryKey("B"));
  values.set(
    takeKey("A"),
    JSON.stringify({
      user: "A",
      id: "take",
      clips: [{ uri: "idb:take" }, { uri: "B/local" }],
    }),
  );
  files.add("idb:take");
  values.set("origins.revoke.v1.pending", "pending");
  let closed = 0;
  await cleanup.clearCopy("A", async () => {
    assert(!values.has(libraryKey("A")));
    await assert.rejects(cleanup.write("A", libraryKey("A"), "{}"));
    closed++;
  });
  assert.equal(closed, 1);
  assert(locks.has("A"));
  assert.equal(values.get(libraryKey("B")), originalB);
  assert(files.has("B/local"));
  assert(!files.has("idb:take"));
  assert(!files.has("A/local"));
  for (const key of [
    draftKey("A"),
    takeKey("A"),
    watchPrefix + "A",
    "origins-favorites-v1/A",
    deferralsKey("A"),
    questionsKey("A"),
    archiveHistoryKey("A"),
    decisionsKey("A"),
    mapKey("A"),
    chapterPrefix("A") + "test",
    planPrefix("A") + "test",
    "origins-skipped-v1/A",
    "origins-history-pilot-v1/A/1",
    "origins-playback-v1/A/r/mix",
  ])
    assert(!values.has(key));
  assert(values.has("origins-device-v1"));
  assert(values.has("origins.revoke.v1.pending"));
  await cleanup.write(
    "A",
    libraryKey("A"),
    JSON.stringify({ conversations: [] }),
  );
  assert(values.has(libraryKey("A")));
});

test("si se interrumpe la limpieza web, los índices siguen disponibles para reintentar", async () => {
  const { boot, values, files } = fixture();
  let closed = false;
  const close = async () => {
    closed = true;
  };
  await assert.rejects(boot("A/local").clearCopy("A", close), /interrupted/);
  assert(!closed);
  assert(values.has(libraryKey("A")));
  assert(files.has("A/local"));
  await boot().clearCopy("A", close);
  assert(closed);
  assert(!files.has("A/local"));
  assert(files.has("B/local"));
});
