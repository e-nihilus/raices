import test from "node:test";
import assert from "node:assert/strict";
import {
  localCleanup,
  draftKey,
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
    values.set("origins-skipped-v1/" + user, "[]");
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
  assert.equal(values.size, 6);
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
