// The indexes remain available until every referenced file has been removed.
// Never infer deletion from a missing session or an unsuccessful HTTP request.
export const takePrefix = "origins-take-v1/";
export const takeKey = (user: string) => takePrefix + user;
export const chapterPrefix = (user: string) =>
  "origins-chapters-v1/" + encodeURIComponent(user) + "/";
export const chapterTitlesKey = (user: string, id: string) =>
  chapterPrefix(user) + encodeURIComponent(id);
export const planPrefix = (user: string) =>
  "origins-plan-v1/" + encodeURIComponent(user) + "/";
export const archiveHistoryKey = (user: string) =>
  "origins-archive-history-v1/" + user;
export const treeCardsKey = (user: string) => "origins-tree-cards-v1/" + user;
export const mapKey = (user: string) => "origins-map-v1/" + user;
export const decisionsKey = (user: string) => "origins-decisions-v1/" + user;
export const questionsKey = (user: string) => "origins-questions-v1/" + user;
export const deferralsKey = (user: string) =>
  "origins-deferred-claims-v1/" + user;
export const favoritesKey = (user: string) => "origins-favorites-v1/" + user;
export const draftKey = (user: string) => "origins-interview-v1/" + user;
export const libraryKey = (user: string) => "raices-library-" + user + "-v1";
export const watchPrefix = "origins-deletion-watch-v1/";
const clipsPrefix = "origins-finished-v1/";
export const isManagedAudio = (relative: string) =>
  /^(?:(?:ExpoAudio|Audio)\/recording-)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:m4a|mp3|wav|webm)$/i.test(
    relative,
  );
export const isExport = (name: string) =>
  /^(?:origins-recuerdos\.json|origins-(?:legado-\d+\.tar|source-\d+|\d+\.(?:zip|mp3|txt)|[a-f0-9-]{36}\.(?:json|zip|tar|mp3|txt|html|part)))$/.test(
    name,
  );

interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}
type Clip = { uri: string };
function draftPaths(data: { clips: Clip[]; pendingClip?: Clip }) {
  return data.pendingClip ? [...data.clips, data.pendingClip] : data.clips;
}
export function localCleanup(
  store: Storage,
  remove: (uri: string) => Promise<void>,
  clearLock: (user: string) => Promise<void>,
  save = (_user: string, key: string, value: string) =>
    store.setItem(key, value),
  normalize = (uri: string) => uri,
) {
  const blocked = new Set<string>();
  const writes = new Map<string, Promise<void>>();
  async function writeValue(user: string, key: string, value: string) {
    if (key === takeKey(user)) {
      const previous = await store.getItem(key);
      if (previous && JSON.parse(previous).id !== JSON.parse(value).id)
        throw Error("Ya hay una grabación pendiente en esta cuenta.");
    }
    await save(user, key, value);
  }
  function write(user: string, key: string, value: string) {
    if (blocked.has(user))
      return Promise.reject(Error("Cuenta en proceso de eliminación."));
    const task = (writes.get(user) ?? Promise.resolve()).then(() =>
      writeValue(user, key, value),
    );
    const settled = task.catch(() => {});
    writes.set(user, settled);
    return task;
  }
  async function inventory(user: string) {
    const keys = [
      libraryKey(user),
      draftKey(user),
      takeKey(user),
      favoritesKey(user),
      deferralsKey(user),
      questionsKey(user),
      archiveHistoryKey(user),
      decisionsKey(user),
      mapKey(user),
      treeCardsKey(user),
      "origins-skipped-v1/" + user,
      ...(await store.getAllKeys()).filter(
        (k) =>
          k.startsWith(chapterPrefix(user)) ||
          k.startsWith(planPrefix(user)) ||
          k.startsWith("origins-history-pilot-v1/" + user + "/") ||
          k.startsWith("origins-playback-v1/" + encodeURIComponent(user) + "/"),
      ),
    ];
    const library = JSON.parse(
      (await store.getItem(keys[0])) ?? '{"conversations":[]}',
    );
    const draft = JSON.parse((await store.getItem(keys[1])) ?? '{"clips":[]}');
    const paths = new Set<string>();
    for (const c of library.conversations)
      if (c.audioUri) paths.add(c.audioUri);
    for (const clip of draftPaths(draft)) paths.add(clip.uri);
    const take = await store.getItem(takeKey(user));
    if (take) for (const clip of JSON.parse(take).clips) paths.add(clip.uri);
    return { keys, paths };
  }
  // An old or migrated index can reference a file retained by a second account.
  async function removeUnshared(
    paths: Set<string>,
    excluded: string[],
    user: string,
  ) {
    const remaining = new Set([...paths].map(normalize));
    for (const key of await store.getAllKeys()) {
      if (excluded.includes(key)) continue;
      const library = /^raices-library-.+-v1$/.test(key);
      if (
        !library &&
        !key.startsWith("origins-interview-v1/") &&
        !key.startsWith(takePrefix)
      )
        continue;
      const raw = await store.getItem(key);
      if (!raw) continue;
      const data = JSON.parse(raw);
      if (library)
        for (const item of data.conversations) {
          if (item.audioUri) remaining.delete(normalize(item.audioUri));
        }
      else
        for (const item of draftPaths(data))
          remaining.delete(normalize(item.uri));
    }
    for (const path of remaining) {
      if (
        path.startsWith("origins-v1:") &&
        !path.startsWith("origins-v1:" + user + ":")
      )
        throw Error("Referencia privada de otra cuenta.");
      await remove(path);
    }
  }
  // Read only the opaque index. Never remove a file still referenced by a
  // library, draft or pending take, including those of another account.
  async function finishTake(user: string, id: string) {
    await writes.get(user);
    const key = takeKey(user);
    const raw = await store.getItem(key);
    if (!raw) return;
    const take = JSON.parse(raw);
    if (take.user !== user || take.id !== id)
      throw Error("La toma ha cambiado.");
    const paths = new Set<string>();
    for (const { uri } of take.clips) {
      if (uri.startsWith("idb:") && uri !== "idb:" + id)
        throw Error("Referencia de otra toma.");
      paths.add(uri);
    }
    await removeUnshared(paths, [key], user);
    await store.removeItem(key);
  }
  async function drainClips(key: string) {
    const raw = await store.getItem(key);
    if (!raw) return;
    const { user, id, paths } = JSON.parse(raw);
    if (key !== clipsPrefix + user + "/" + id)
      throw Error("Referencia de entrevista no válida.");
    const draft = await store.getItem(draftKey(user));
    if (draft && JSON.parse(draft).id === id)
      await store.removeItem(draftKey(user));
    await removeUnshared(new Set(paths), [], user);
    await store.removeItem(key);
  }
  async function finish(user: string, id: string, clips: Clip[]) {
    const key = clipsPrefix + user + "/" + id;
    await store.setItem(
      key,
      JSON.stringify({ user, id, paths: clips.map((c) => c.uri) }),
    );
    // Once journaled, retries belong to recovery. Never let a discarded
    // interview resume with only some of its files remaining.
    await drainClips(key);
  }
  async function removeCopy(user: string) {
    await writes.get(user);
    const { keys, paths } = await inventory(user);
    await removeUnshared(paths, keys, user);
    for (const key of keys) await store.removeItem(key);
  }

  // Local sign-out must never mark an account as deleted or trigger the
  // server deletion workflow. Keep the indexes until their audio is removed.
  async function clearCopy(user: string, close: () => Promise<void>) {
    if (blocked.has(user)) throw Error("Eliminación en curso.");
    blocked.add(user);
    try {
      const watch = watchPrefix + user;
      if ((await store.getItem(watch)) === "confirmed")
        throw Error("Cuenta en proceso de eliminación.");
      for (const key of await store.getAllKeys()) {
        if (key.startsWith(clipsPrefix + user + "/")) await drainClips(key);
      }
      await removeCopy(user);
      await store.removeItem(watch);
      await close();
    } finally {
      blocked.delete(user);
    }
  }

  async function purge(user: string) {
    blocked.add(user);
    await removeCopy(user);
    await clearLock(user);
    await store.removeItem(watchPrefix + user);
    writes.delete(user);
  }
  async function erase(user: string, confirm: () => Promise<void>) {
    if (blocked.has(user)) throw Error("Eliminación en curso.");
    blocked.add(user);
    try {
      await writes.get(user);
      await inventory(user); // Fail before requesting deletion if the indexes are unreadable.
      await confirm();
    } catch (error) {
      blocked.delete(user);
      throw error;
    }
    await store.setItem(watchPrefix + user, "confirmed");
    await purge(user);
  }
  async function recover(check: (receipt: string) => Promise<boolean>) {
    const keys = await store.getAllKeys();
    let ok = true;
    for (const key of keys.filter((k) => k.startsWith(clipsPrefix))) {
      try {
        await drainClips(key);
      } catch {
        ok = false;
      }
    }
    const results = await Promise.allSettled(
      keys.map(async (key) => {
        if (!key.startsWith(watchPrefix)) return;
        const receipt = await store.getItem(key);
        if (receipt && (receipt === "confirmed" || (await check(receipt)))) {
          await store.setItem(key, "confirmed");
          await purge(key.slice(watchPrefix.length));
        }
      }),
    );
    return ok && results.every((r) => r.status === "fulfilled");
  }
  function retire(user: string, uri: string) {
    return removeUnshared(new Set([uri]), [], user);
  }
  return { write, finish, finishTake, retire, clearCopy, erase, recover };
}
