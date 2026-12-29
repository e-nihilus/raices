import test from "node:test";
import assert from "node:assert/strict";
import {
  randomUUID,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { createVault } from "../../mobile/src/lib/vault.ts";
import {
  audioRef,
  chunkSize,
  sealedSize,
} from "../../mobile/src/lib/vault-format.ts";
import { libraryKey, draftKey } from "../../mobile/src/lib/local-cleanup.ts";

// Exercise the application storage and migration code with an in-memory
// filesystem, provider-backed AES-GCM and simulated interruptions.
function fixture() {
  const values = new Map<string, string>(),
    keys = new Map<string, string>(),
    files = new Map<string, Buffer>();

  const faults = { stopAfterPointer: false, stopAfterBlock: false };
  const kv = {
    async getAllKeys() {
      return [...values.keys()];
    },
    async getItem(k: string) {
      return values.get(k) ?? null;
    },
    async setItem(k: string, v: string) {
      values.set(k, v);
      if (
        faults.stopAfterPointer &&
        k === libraryKey("a") &&
        v.includes("origins-v1:")
      ) {
        faults.stopAfterPointer = false;
        throw Error("interrupted");
      }
    },
    async removeItem(k: string) {
      values.delete(k);
    },
  };
  const secure = {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 3,
    async getItemAsync(k: string) {
      return keys.get(k) ?? null;
    },
    async setItemAsync(k: string, v: string) {
      keys.set(k, v);
    },
    async deleteItemAsync(k: string) {
      keys.delete(k);
    },
  };
  class Path {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts
        .map((p) => (typeof p === "string" ? p : p.uri))
        .join("/");
    }
  }
  class Directory extends Path {
    create() {}
    list() {
      return [...files.keys()].filter((name) =>
        name.startsWith(this.uri + "/"),
      );
    }
    get exists() {
      return this.list().length > 0;
    }
    delete() {
      for (const f of this.list()) files.delete(f);
    }
  }
  class File extends Path {
    get extension() {
      return this.uri.slice(this.uri.lastIndexOf("."));
    }
    get exists() {
      return files.has(this.uri);
    }
    get size() {
      return files.get(this.uri)?.length ?? 0;
    }
    create() {
      files.set(this.uri, Buffer.alloc(0));
    }
    write(data: Uint8Array) {
      files.set(this.uri, Buffer.from(data));
    }
    delete() {
      files.delete(this.uri);
    }
    async bytes() {
      return files.get(this.uri)!;
    }
    open() {
      let offset = 0;
      return {
        readBytes: (n: number) => {
          const start = offset;
          offset += n;
          return files.get(this.uri)!.subarray(start, offset);
        },
        writeBytes: (chunk: Buffer) => {
          files.set(this.uri, Buffer.concat([files.get(this.uri)!, chunk]));
          if (faults.stopAfterBlock) {
            faults.stopAfterBlock = false;
            throw Error("interrupted");
          }
        },
        close() {},
      };
    }
  }
  const paths = {
    document: new Directory("file:///Documents"),
    availableDiskSpace: 100 * 1024 * 1024,
  };
  const boot = () =>
    createVault<Buffer, Directory>(
      kv,
      secure,
      {
        randomUUID,
        async generate() {
          return randomBytes(32);
        },
        async encode(key) {
          return key.toString("base64");
        },
        async decode(value) {
          return Buffer.from(value, "base64");
        },
        async seal(key, data, aad) {
          const nonce = randomBytes(12);
          const cipher = createCipheriv("aes-256-gcm", key, nonce);
          cipher.setAAD(aad);
          return Buffer.concat([
            nonce,
            cipher.update(data),
            cipher.final(),
            cipher.getAuthTag(),
          ]);
        },
        async decrypt(key, data, aad) {
          const decipher = createDecipheriv(
            "aes-256-gcm",
            key,
            data.subarray(0, 12),
          );
          decipher.setAAD(aad);
          decipher.setAuthTag(data.subarray(-16));
          return Buffer.concat([
            decipher.update(data.subarray(12, -16)),
            decipher.final(),
          ]);
        },
      },
      { Directory, File, Paths: paths },
    );
  const audio = "file:///Documents/" + randomUUID() + ".m4a";
  const bytes = Buffer.alloc(chunkSize * 2 + 37, 87);
  bytes.write("audio de prueba");
  files.set(audio, bytes);
  values.set(
    libraryKey("a"),
    JSON.stringify({
      people: [{ name: "Nombre privado" }],
      conversations: [{ audioUri: audio, status: "local" }],
    }),
  );
  values.set(
    draftKey("a"),
    JSON.stringify({
      id: "entrevista",
      history: ["relato privado"],
      clips: [],
    }),
  );
  return { values, keys, files, paths, faults, boot, audio, bytes };
}

test("migración nativa conserva texto y audio de varios bloques sin contenido legible en los índices", async () => {
  const { boot, values, files, audio, bytes } = fixture();
  const store = boot();
  await store.migratePrivate("a");
  assert(!files.has(audio));
  for (const item of [...values.values(), ...files.values()]) {
    assert(
      !item.includes("Nombre privado") &&
        !item.includes("relato privado") &&
        !item.includes("audio de prueba"),
    );
  }
  const loaded = JSON.parse((await boot().readPrivate(libraryKey("a")))!);
  assert.equal(loaded.people[0].name, "Nombre privado");
  assert.equal(
    JSON.parse((await boot().readPrivate(draftKey("a")))!).history[0],
    "relato privado",
  );
  const uri = loaded.conversations[0].audioUri;
  assert.equal(store.protectedSize(uri), bytes.length);
  const chunks: Uint8Array[] = [];
  await boot().readAudio(uri, (b) => chunks.push(b));
  assert.deepEqual(Buffer.concat(chunks), bytes);
  assert.equal(sealedSize(bytes.length), bytes.length + 84);
  await boot().migratePrivate("a");
  assert.equal(files.size, 3);
});

test("sin espacio o con una copia interrumpida se mantiene el original para reintentar", async () => {
  const { boot, files, paths, faults, audio, bytes } = fixture();
  paths.availableDiskSpace = 10;
  await assert.rejects(boot().migratePrivate("a"), /espacio/);
  paths.availableDiskSpace = 10 * 1024 * 1024;
  faults.stopAfterBlock = true;
  await assert.rejects(boot().migratePrivate("a"), /interrupted/);
  assert.deepEqual(files.get(audio), bytes);
  await boot().migratePrivate("a");
  assert(!files.has(audio));
});

test("un cierre entre guardar el índice y retirar el original se recupera al abrir", async () => {
  const { boot, files, faults, audio } = fixture();
  faults.stopAfterPointer = true;
  await assert.rejects(boot().migratePrivate("a"), /interrupted/);
  assert(files.has(audio));
  await boot().migratePrivate("a");
  assert(!files.has(audio));
});

test("la pérdida de la clave no reemplaza los datos y la baja elimina solo la clave propia", async () => {
  const { boot, keys, values } = fixture();
  const vault = boot();
  await vault.migratePrivate("a");
  await vault.writePrivate("b", libraryKey("b"), '{"conversations":[]}');
  assert.equal(keys.size, 2);
  const before = values.get(libraryKey("a"));
  const saved = keys.get("origins.vault.v1.a")!;
  keys.delete("origins.vault.v1.a");
  await assert.rejects(boot().migratePrivate("a"), /clave/);
  await assert.rejects(
    boot().writePrivate("a", libraryKey("a"), '{"conversations":[]}'),
    /clave/,
  );
  assert.equal(values.get(libraryKey("a")), before);
  keys.set("origins.vault.v1.a", saved);
  await boot().eraseVault("a");
  assert.equal(keys.size, 1);
  assert.equal(
    await boot().readPrivate(libraryKey("b")),
    '{"conversations":[]}',
  );
});

test("una copia incompleta nunca sustituye al original tras un reinicio", async () => {
  const { boot, files, values, faults, audio } = fixture();
  faults.stopAfterPointer = true;
  await assert.rejects(boot().migratePrivate("a"));
  const ref = audioRef(
    JSON.parse(values.get(libraryKey("a"))!).conversations[0].audioUri,
  )!;
  const name = [...files.keys()].find((f) => f.endsWith(ref.id + ".bin"))!;
  files.set(name, files.get(name)!.subarray(0, 8));
  await assert.rejects(boot().migratePrivate("a"), /incompleto/);
  assert(files.has(audio));
});

test("una migración conserva un original que todavía usa otra cuenta", async () => {
  const { boot, files, values, audio, bytes } = fixture();
  values.set(libraryKey("b"), values.get(libraryKey("a"))!);
  await boot().migratePrivate("a");
  assert(files.has(audio));
  await boot().migratePrivate("b");
  assert(!files.has(audio));
  await boot().eraseVault("a");
  const second = JSON.parse((await boot().readPrivate(libraryKey("b")))!);
  const chunks: Uint8Array[] = [];
  await boot().readAudio(second.conversations[0].audioUri, (b) =>
    chunks.push(b),
  );
  assert.deepEqual(Buffer.concat(chunks), bytes);
});

test("la limpieza de una entrevista cifrada funciona usando solo el índice", async () => {
  const { localCleanup } =
    await import("../../mobile/src/lib/local-cleanup.ts");
  const { boot, files, values } = fixture();
  const uri = "file:///Documents/ExpoAudio/recording-" + randomUUID() + ".m4a";
  files.set(uri, Buffer.from("respuesta de prueba"));
  values.set(
    draftKey("a"),
    JSON.stringify({
      id: "entrevista",
      history: ["relato privado"],
      clips: [{ uri }],
    }),
  );
  const vault = boot();
  await vault.migratePrivate("a");
  const draft = JSON.parse((await vault.readPrivate(draftKey("a")))!);
  assert(!files.has(uri));
  const cleanup = localCleanup(
    {
      async getItem(k) {
        return values.get(k) ?? null;
      },
      async setItem(k, v) {
        values.set(k, v);
      },
      async getAllKeys() {
        return [...values.keys()];
      },
      removeItem: vault.removePrivate,
    },
    async (ref) => vault.deleteProtected(ref),
    async () => {},
    vault.writePrivate,
  );
  await cleanup.finish("a", draft.id, draft.clips);
  assert(!values.has(draftKey("a")));
  assert.equal(vault.protectedSize(draft.clips[0].uri), null);
  assert.equal(files.size, 2);
});

test("el lector conserva la biblioteca y el audio v1 sin reescribir en claro", async () => {
  const { boot, files, keys, values } = fixture();
  files.clear();
  values.clear();
  // Frozen v1 writer for synthetic data, independent of the current format helpers.
  const key = randomBytes(32);
  keys.set("origins.vault.v1.a", key.toString("base64"));
  function saveV1(id: string, purpose: string, text: string) {
    const iv = randomBytes(12);
    const bytes = Buffer.from(text);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(
      Buffer.from(JSON.stringify(["origins-v1", purpose, id, bytes.length, 0])),
    );
    files.set(
      "file:///Documents/OriginsPrivate/a/" + id + ".bin",
      Buffer.concat([
        iv,
        cipher.update(bytes),
        cipher.final(),
        cipher.getAuthTag(),
      ]),
    );
  }
  const id = randomUUID(),
    audio = randomUUID();
  const audioUri = "origins-v1:a:" + audio + ":5:m4a";
  const record = JSON.stringify({
    conversations: [{ title: "prueba v1", audioUri }],
  });
  saveV1(audio, "a/m4a", "audio");
  saveV1(id, "raices-library-a-v1", record);
  values.set(
    "raices-library-a-v1",
    JSON.stringify({ vault: 1, user: "a", id, conversations: [{ audioUri }] }),
  );
  const before = new Map(values);
  const reader = boot();
  assert.equal(await reader.readPrivate(libraryKey("a")), record);
  const result: Uint8Array[] = [];
  await reader.readAudio(audioUri, (chunk) => result.push(chunk));
  assert.equal(Buffer.concat(result).toString(), "audio");
  assert.deepEqual(values, before);
  assert.equal(files.size, 2);
});
