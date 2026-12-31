import { hash as digest, randomUUID } from "node:crypto";
import {
  collections,
  type Collection,
  type Library,
  type LibraryChanges,
  type SyncRequest,
  type SyncReply,
} from "@raices/shared";

const hash = (value: unknown) =>
  digest("sha256", JSON.stringify(value), "base64url");
type Index = {
  scope: string;
  expires: number;
  meta: string;
  rows: Record<Collection, Map<string, string>>;
  size: number;
};

// Keep only IDs and fingerprints. Recompute from the authorized view on every
// request so changes to derived evidence, visibility and permissions count too.
export function createLibrarySync(now = Date.now) {
  const versions = new Map<string, Index>();
  let size = 0;
  function forget(key: string, index: Index) {
    versions.delete(key);
    size -= index.size;
  }
  function remember(index: Index) {
    const revision = randomUUID();
    versions.set(revision, index);
    size += index.size;
    for (const [key, old] of versions) {
      if (size <= 100000 && versions.size <= 256) break;
      forget(key, old);
    }
    return revision;
  }

  return (
    family: string,
    user: string,
    data: Library,
    request: SyncRequest,
  ) => {
    const time = now();
    for (const [key, index] of versions)
      if (index.expires <= time) forget(key, index);
    const scope = JSON.stringify([family, user]);
    const base = request.mode === "index" ? undefined : request.revision;
    const cached = base && versions.get(base);
    const previous = cached && cached.scope === scope ? cached : undefined;
    const { conversations, documents, people, relationships, ...meta } = data;
    const rows = { conversations, documents, people, relationships };
    const index: Index = {
      scope,
      expires: time + 30 * 60_000,
      meta: hash(meta),
      rows: {} as Index["rows"],
      size: 0,
    };
    const changes: LibraryChanges = {};

    for (const kind of collections) {
      const repair = new Set(
        request.mode === "offline" && kind !== "people"
          ? request.repair?.[kind]
          : [],
      );
      const items = rows[kind] ?? [];
      const current = new Map<string, string>();
      const old = previous?.rows[kind];
      const upsert = items.filter((item) => {
        const digest = hash(item);
        current.set(item.id, digest);
        return old && (old.get(item.id) !== digest || repair.has(item.id));
      });
      index.rows[kind] = current;
      index.size += items.length;
      if (!old) continue;
      const deleted: string[] = [];
      let position = 0;
      let reordered = kind === "relationships" && repair.size > 0;
      for (const id of old.keys()) {
        if (!current.has(id)) deleted.push(id);
        else if (items[position++]?.id !== id) reordered = true;
      }
      // An upload may have been removed on another device before this
      // account's first read of the accepted recording.
      for (const id of repair)
        if (!current.has(id) && !old.has(id)) deleted.push(id);
      if (upsert.length || deleted.length || reordered) {
        // Insertions at the end already follow upsert order.
        Object.assign(changes, {
          [kind]: {
            upsert,
            deleted,
            ...(reordered && { order: [...current.keys()] }),
          },
        });
      }
    }
    const unchanged =
      previous?.meta === index.meta && !Object.keys(changes).length;
    if (request.mode === "detail") {
      if (!unchanged) return { type: "expired" } as const;
      const ids = new Set(request.ids);
      return {
        type: "detail",
        revision: request.revision,
        items: (rows[request.collection] ?? []).filter((item) =>
          ids.has(item.id),
        ),
      } as const;
    }
    if (request.mode === "index") {
      return {
        type: "index",
        revision: remember(index),
        meta,
        collections: Object.fromEntries(
          collections.map((k) => [k, [...index.rows[k].keys()]]),
        ),
      } as const;
    }
    // Offline clients request all missing details inline to avoid a second
    // database read and a race between reading the index and its contents.
    if (!base || !previous)
      return {
        type: "full",
        revision: remember(index),
        data,
      } satisfies SyncReply;
    if (unchanged)
      return { type: "unchanged", revision: base } satisfies SyncReply;
    return {
      type: "delta",
      base,
      revision: remember(index),
      changes,
      meta,
    } satisfies SyncReply;
  };
}
