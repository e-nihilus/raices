import {
  audioRef,
  chunkSize,
  context,
  overhead,
  privateKey,
  recordIndex,
  sealedSize,
} from "./vault-format";
import {
  draftKey,
  favoritesKey,
  deferralsKey,
  questionsKey,
  archiveHistoryKey,
  decisionsKey,
  mapKey,
  treeCardsKey,
  chapterPrefix,
  planPrefix,
  libraryKey,
  isManagedAudio,
  takeKey,
  takePrefix,
} from "./local-cleanup";

interface LocalFile {
  uri: string;
  size: number;
  exists: boolean;
  extension: string;
  create(): void;
  delete(): void;
  bytes(): Promise<Uint8Array>;
  write(data: Uint8Array): void;
  open(): {
    readBytes(length: number): Uint8Array;
    writeBytes(bytes: Uint8Array): void;
    close(): void;
  };
}
interface Folder {
  uri: string;
  exists: boolean;
  list(): unknown[];
  delete(): void;
  create(options: { intermediates: boolean; idempotent: boolean }): void;
}
interface Provider<Secret> {
  generate(): Promise<Secret>;
  encode(key: Secret): Promise<string>;
  decode(encoded: string): Promise<Secret>;
  seal(key: Secret, bytes: Uint8Array, aad: Uint8Array): Promise<Uint8Array>;
  decrypt(key: Secret, bytes: Uint8Array, aad: Uint8Array): Promise<Uint8Array>;
  randomUUID(): string;
}
export function createVault<Secret, D extends Folder>(
  AsyncStorage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
    getAllKeys(): Promise<readonly string[]>;
  },
  SecureStore: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: number;
    getItemAsync(
      key: string,
      options: { keychainAccessible: number },
    ): Promise<string | null>;
    setItemAsync(
      key: string,
      value: string,
      options: { keychainAccessible: number },
    ): Promise<void>;
    deleteItemAsync(
      key: string,
      options: { keychainAccessible: number },
    ): Promise<void>;
  },
  { generate, encode, decode, seal, decrypt, randomUUID }: Provider<Secret>,
  {
    Directory,
    File,
    Paths,
  }: {
    Directory: new (...args: (D | string)[]) => D;
    File: new (...args: (D | string)[]) => LocalFile;
    Paths: { document: D; availableDiskSpace: number };
  },
) {
  const scope = (user: string) => {
    if (!/^[a-z0-9-]+$/i.test(user)) throw Error("Cuenta local no válida.");
    return new Directory(Paths.document, "OriginsPrivate", user);
  };
  const keyId = (user: string) => "origins.vault.v1." + user;
  const options = {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  };
  const opening = new Map<string, Promise<Secret>>();
  async function readKey(user: string, create: boolean) {
    const dir = scope(user);
    const stored = await SecureStore.getItemAsync(keyId(user), options);
    if (stored) return decode(stored);
    if (!create || (dir.exists && dir.list().length))
      throw Error(
        "No se encuentra la clave de esta copia. No se han sobrescrito tus datos.",
      );
    const key = await generate();
    const encoded = await encode(key);
    await SecureStore.setItemAsync(keyId(user), encoded, options);
    if ((await SecureStore.getItemAsync(keyId(user), options)) !== encoded)
      throw Error("No se pudo guardar la clave.");
    return key;
  }
  function getKey(user: string, create = false) {
    const pending = opening.get(user);
    if (pending) return pending;
    const result = readKey(user, create).finally(() => opening.delete(user));
    opening.set(user, result);
    return result;
  }
  function fileOf(user: string, id: string) {
    if (!/^[a-f0-9-]{36}$/i.test(id))
      throw Error("Referencia privada no válida.");
    return new File(scope(user), id + ".bin");
  }
  function space(size: number) {
    if (Paths.availableDiskSpace < size + 1024 * 1024)
      throw Error(
        "Libera espacio para proteger tus archivos y vuelve a intentarlo.",
      );
  }
  function remove(file: LocalFile) {
    if (file.exists) file.delete();
  }
  async function readAudio(uri: string, write: (bytes: Uint8Array) => void) {
    const ref = audioRef(uri);
    if (!ref) throw Error("Referencia de audio no válida.");
    const { user, id, size, extension } = ref;
    const file = fileOf(user, id);
    if (!file.exists || file.size !== sealedSize(size))
      throw Error("Audio local incompleto.");
    const key = await getKey(user);
    const handle = file.open();
    try {
      for (let offset = 0; offset < size; offset += chunkSize) {
        const length = Math.min(size - offset, chunkSize);
        const bytes = handle.readBytes(length + overhead);
        if (bytes.length !== length + overhead)
          throw Error("Falta parte de la grabación.");
        write(
          await decrypt(
            key,
            bytes,
            context(user + "/" + extension, id, size, offset),
          ),
        );
      }
    } finally {
      handle.close();
    }
  }
  async function protectAudio(
    user: string,
    uri: string,
    extension: string,
    plan?: (ref: string) => Promise<void>,
  ) {
    const source = new File(uri);
    const size = source.size;
    space(sealedSize(size));
    const key = await getKey(user, true);
    const id = randomUUID();
    const ref = "origins-v1:" + user + ":" + id + ":" + size + ":" + extension;
    await plan?.(ref);
    const file = fileOf(user, id);
    scope(user).create({ intermediates: true, idempotent: true });
    file.create();
    try {
      const input = source.open();
      try {
        const output = file.open();
        try {
          for (let offset = 0; offset < size; offset += chunkSize) {
            const length = Math.min(size - offset, chunkSize);
            const bytes = input.readBytes(length);
            if (bytes.length !== length)
              throw Error("No se pudo leer toda la grabación.");
            output.writeBytes(
              await seal(
                key,
                bytes,
                context(user + "/" + extension, id, size, offset),
              ),
            );
          }
        } finally {
          output.close();
        }
      } finally {
        input.close();
      }
      // Read the stored bytes back through the same authenticated path as playback.
      await readAudio(ref, () => {});
      return ref;
    } catch (error) {
      remove(file);
      throw error;
    }
  }
  function protectedSize(uri: string) {
    const ref = audioRef(uri);
    if (!ref) return null;
    const file = fileOf(ref.user, ref.id);
    return file.exists && file.size === sealedSize(ref.size) ? ref.size : null;
  }
  function deleteProtected(uri: string) {
    const ref = audioRef(uri);
    if (!ref) throw Error("Referencia de audio no válida.");
    remove(fileOf(ref.user, ref.id));
  }
  function ownedKey(user: string, key: string) {
    return (
      key === libraryKey(user) ||
      key === draftKey(user) ||
      key === favoritesKey(user) ||
      key === deferralsKey(user) ||
      key === questionsKey(user) ||
      key === archiveHistoryKey(user) ||
      key === decisionsKey(user) ||
      key === mapKey(user) ||
      key === treeCardsKey(user) ||
      key.startsWith(chapterPrefix(user)) ||
      key.startsWith(planPrefix(user)) ||
      key === takeKey(user) ||
      key === "origins-skipped-v1/" + user ||
      key.startsWith("origins-history-pilot-v1/" + user + "/") ||
      key.startsWith("origins-playback-v1/" + encodeURIComponent(user) + "/")
    );
  }
  type Index = { vault: number; user: string; recordId?: string; id: string };
  function indexOf(raw: string | null): Index | null {
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.vault != null && parsed.vault !== 1)
      throw Error("Actualiza Origins para abrir esta copia.");
    return parsed?.vault === 1 ? parsed : null;
  }
  async function readRecord(key: string, index: Index) {
    const { user } = index;
    if (!ownedKey(user, key))
      throw Error("La copia no pertenece a esta cuenta.");
    const id = index.recordId ?? index.id;
    const bytes = await fileOf(user, id).bytes();
    const decoded = await decrypt(
      await getKey(user),
      bytes,
      context(key, id, bytes.length - overhead, 0),
    );
    return new TextDecoder().decode(decoded);
  }
  async function readPrivate(key: string) {
    const raw = await AsyncStorage.getItem(key);
    const index = indexOf(raw);
    return index ? readRecord(key, index) : raw;
  }
  async function writePrivate(user: string, key: string, value: string) {
    if (!privateKey(key)) return AsyncStorage.setItem(key, value);
    if (!ownedKey(user, key))
      throw Error("La copia no pertenece a esta cuenta.");
    const old = indexOf(await AsyncStorage.getItem(key));
    if (old && old.user !== user)
      throw Error("La copia no pertenece a esta cuenta.");
    const id = randomUUID();
    const bytes = new TextEncoder().encode(value);
    space(bytes.length + overhead);
    const secret = await getKey(user, true);
    scope(user).create({ intermediates: true, idempotent: true });
    const file = fileOf(user, id);
    const index = recordIndex(user, key, id, value);
    try {
      file.create();
      file.write(await seal(secret, bytes, context(key, id, bytes.length, 0)));
      if ((await readRecord(key, index)) !== value)
        throw Error("No se pudo verificar la copia local.");
    } catch (error) {
      remove(file);
      throw error;
    }
    const serialized = JSON.stringify(index);
    await AsyncStorage.setItem(key, serialized);
    if ((await AsyncStorage.getItem(key)) !== serialized)
      throw Error("No se pudo confirmar la copia protegida.");
    if (old && old.user === user) {
      try {
        remove(fileOf(user, old.recordId ?? old.id));
      } catch {
        /* Retired ciphertext is removed with the account. */
      }
    }
  }
  async function removePrivate(key: string) {
    const old = privateKey(key)
      ? indexOf(await AsyncStorage.getItem(key))
      : null;
    await AsyncStorage.removeItem(key);
    if (old && ownedKey(old.user, key))
      remove(fileOf(old.user, old.recordId ?? old.id));
  }
  async function eraseVault(user: string) {
    const dir = scope(user);
    if (dir.exists) dir.delete();
    await AsyncStorage.removeItem(migrationKey(user));
    await SecureStore.deleteItemAsync(keyId(user), options);
  }

  // Relative file names avoid retaining the installation-specific iOS container path.
  function managedSource(uri: string) {
    const root = Paths.document.uri.replace(/\/?$/, "/");
    if (uri.startsWith(root) && isManagedAudio(uri.slice(root.length)))
      return new File(uri);
    const old = uri.split("/Documents/").at(-1);
    if (
      old &&
      uri.startsWith("file:") &&
      uri.includes("/Documents/") &&
      isManagedAudio(old)
    )
      return new File(Paths.document, old);
    return null;
  }
  const migrationKey = (user: string) => "origins-retire-v1/" + user;
  type PlaybackCheck = (ref: string, duration: number) => Promise<number>;
  async function retire(user: string, verify?: PlaybackCheck) {
    const key = migrationKey(user);
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return;
    const { source, ref, duration } = JSON.parse(raw);
    if (audioRef(ref)?.user !== user)
      throw Error("Referencia privada no válida.");
    let referenced = false,
      committed = false;
    for (const name of await AsyncStorage.getAllKeys()) {
      if (
        !name.startsWith("raices-library-") &&
        !name.startsWith("origins-interview-v1/") &&
        !name.startsWith(takePrefix)
      )
        continue;
      const value = await AsyncStorage.getItem(name);
      if (!value) continue;
      const data = JSON.parse(value);
      const paths: string[] = name.startsWith("raices-library-")
        ? data.conversations.map((c: { audioUri?: string }) => c.audioUri)
        : data.clips.map((c: { uri: string }) => c.uri);
      if (paths.includes(source)) referenced = true;
      if (paths.includes(ref)) committed = true;
    }
    const file = managedSource(source);
    if (committed && !referenced && file?.exists) {
      // After an interrupted migration, verify the on-disk audio again before retiring the source.
      await readAudio(ref, () => {});
      if (verify) {
        try {
          await verify(ref, duration ?? 0);
        } catch {
          return false;
        }
      }
      remove(file);
    }
    if (!committed && referenced && file?.exists) deleteProtected(ref);
    await AsyncStorage.removeItem(key);
  }
  async function migrate(user: string, verify?: PlaybackCheck) {
    if ((await retire(user, verify)) === false) return;
    const keys = [
      libraryKey(user),
      draftKey(user),
      "origins-skipped-v1/" + user,
      ...(await AsyncStorage.getAllKeys()).filter((k) =>
        k.startsWith("origins-history-pilot-v1/" + user + "/"),
      ),
    ];
    for (const key of keys) {
      const raw = await AsyncStorage.getItem(key);
      if (!raw) continue;
      const index = indexOf(raw);
      const value = await readPrivate(key);
      if (!value) continue;
      const data = JSON.parse(value);
      if (!index) await writePrivate(user, key, value);
      // The interview screen verifies the pending response before retiring
      // its original. Migrating it here would create a second sealed file.
      if (key === draftKey(user) && data.pendingClip) continue;
      const library = key === libraryKey(user);
      const field = library ? "audioUri" : "uri";
      for (const entry of library ? data.conversations : (data.clips ?? [])) {
        const source = entry[field];
        if (!source) continue;
        const parsed = audioRef(source);
        if (parsed) {
          if (parsed.user !== user) throw Error("Referencia de otra cuenta.");
          continue;
        }
        const file = managedSource(source);
        if (!file?.exists) continue;
        const ref = await protectAudio(
          user,
          file.uri,
          file.extension.slice(1).toLowerCase(),
        );
        await AsyncStorage.setItem(
          migrationKey(user),
          JSON.stringify({ source, ref, duration: entry.duration }),
        );
        entry[field] = ref;
        await writePrivate(user, key, JSON.stringify(data));
        if ((await retire(user, verify)) === false) return;
      }
    }
  }
  const migrations = new Map<string, Promise<void>>();
  function migratePrivate(user: string, verify?: PlaybackCheck) {
    const running = migrations.get(user);
    if (running) return running;
    const operation = migrate(user, verify).finally(() =>
      migrations.delete(user),
    );
    migrations.set(user, operation);
    return operation;
  }

  return {
    protectAudio,
    readAudio,
    protectedSize,
    deleteProtected,
    readPrivate,
    writePrivate,
    removePrivate,
    eraseVault,
    migratePrivate,
  };
}
