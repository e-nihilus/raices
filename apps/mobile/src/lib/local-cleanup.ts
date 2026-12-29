// The indexes remain available until every referenced file has been removed.
// Never infer deletion from a missing session or an unsuccessful HTTP request.
export const draftKey = (user: string) => "origins-interview-v1/" + user;
export const libraryKey = (user: string) => "raices-library-" + user + "-v1";
export const watchPrefix = "origins-deletion-watch-v1/";
const clipsPrefix = "origins-finished-v1/";
export const isManagedAudio = (relative: string) =>
  /^(?:(?:ExpoAudio|Audio)\/recording-)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:m4a|mp3|wav|webm)$/i.test(
    relative,
  );
export const isExport = (name: string) =>
  /^(?:origins-recuerdos\.json|origins-(?:legado-\d+\.tar|source-\d+|\d+\.(?:zip|mp3|txt)|[a-f0-9-]{36}\.(?:json|zip|tar|mp3|txt|part)))$/.test(
    name,
  );

interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}
type Clip = { uri: string };
export function localCleanup(
  store: Storage,
  remove: (uri: string) => Promise<void>,
  clearLock: (user: string) => Promise<void>,
  save = (_user: string, key: string, value: string) =>
    store.setItem(key, value),
) {
  const blocked = new Set<string>();
  const writes = new Map<string, Promise<void>>();
  function write(user: string, key: string, value: string) {
    if (blocked.has(user))
      return Promise.reject(Error("Cuenta en proceso de eliminación."));
    const task = (writes.get(user) ?? Promise.resolve()).then(() =>
      save(user, key, value),
    );
    const settled = task.catch(() => {});
    writes.set(user, settled);
    return task;
  }
  async function inventory(user: string) {
    const keys = [
      libraryKey(user),
      draftKey(user),
      "origins-skipped-v1/" + user,
      ...(await store.getAllKeys()).filter((k) =>
        k.startsWith("origins-history-pilot-v1/" + user + "/"),
      ),
    ];
    const library = JSON.parse(
      (await store.getItem(keys[0])) ?? '{"conversations":[]}',
    );
    const draft = JSON.parse((await store.getItem(keys[1])) ?? '{"clips":[]}');
    const paths = new Set<string>();
    for (const c of library.conversations)
      if (c.audioUri) paths.add(c.audioUri);
    for (const clip of draft.clips) paths.add(clip.uri);
    return { keys, paths };
  }
  // An old or migrated index can reference a file retained by a second account.
  async function removeUnshared(
    paths: Set<string>,
    excluded: string[],
    user: string,
  ) {
    for (const key of await store.getAllKeys()) {
      if (excluded.includes(key)) continue;
      const library = /^raices-library-.+-v1$/.test(key);
      if (!library && !key.startsWith("origins-interview-v1/")) continue;
      const raw = await store.getItem(key);
      if (!raw) continue;
      const data = JSON.parse(raw);
      if (library)
        for (const item of data.conversations) paths.delete(item.audioUri);
      else for (const item of data.clips) paths.delete(item.uri);
    }
    for (const path of paths) {
      if (
        path.startsWith("origins-v1:") &&
        !path.startsWith("origins-v1:" + user + ":")
      )
        throw Error("Referencia privada de otra cuenta.");
      await remove(path);
    }
  }
  async function drainClips(key: string) {
    const raw = await store.getItem(key);
    if (!raw) return;
    const { user, id, paths } = JSON.parse(raw);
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
  async function purge(user: string) {
    blocked.add(user);
    await writes.get(user);
    const { keys, paths } = await inventory(user);
    await removeUnshared(paths, keys, user);
    for (const key of keys) await store.removeItem(key);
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
  return { write, finish, erase, recover };
}
