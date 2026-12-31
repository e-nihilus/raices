import { libraryIndex } from "./library-index";
import {
  type Library,
  type SyncRepair,
  type SyncReply,
  type SyncRequest,
} from "@raices/shared";

export type CachedLibrary = Library & {
  syncRevision?: string;
  syncRepair?: SyncRepair;
  syncedAt?: string;
};

// Optimistic edits and transient processing stages can diverge from the
// server's last index even if the server later reverts to the same value.
export function markChanged(
  data: CachedLibrary,
  ids: string[],
  kind: keyof SyncRepair = "conversations",
): CachedLibrary {
  if (!ids.length || !data.syncRevision) return data;
  const repair = [...new Set([...(data.syncRepair?.[kind] ?? []), ...ids])];
  if (repair.length > 100)
    return { ...data, syncRevision: undefined, syncRepair: undefined };
  return { ...data, syncRepair: { ...data.syncRepair, [kind]: repair } };
}

export function offlineRequest(data: CachedLibrary): SyncRequest {
  return {
    mode: "offline",
    revision: data.syncRevision,
    repair: data.syncRepair,
  };
}

function invalid(): never {
  throw new SyntaxError("Respuesta de sincronización incompleta");
}

function mergeRows<T extends { id: string }>(
  rows: T[],
  index: () => ReadonlyMap<string, T>,
  delta?: { upsert: T[]; deleted: string[]; order?: string[] },
  local?: (item: T) => boolean,
) {
  if (!delta) return rows;
  if (!Array.isArray(delta.deleted) || !Array.isArray(delta.upsert)) invalid();
  const byId = new Map(index());
  if (local) for (const item of rows) if (local(item)) byId.delete(item.id);
  for (const id of delta.deleted) byId.delete(id);
  for (const item of delta.upsert) {
    if (!item?.id) invalid();
    byId.set(item.id, item);
  }
  if (!delta.order) return [...byId.values()];
  if (
    !Array.isArray(delta.order) ||
    delta.order.length !== byId.size ||
    new Set(delta.order).size !== byId.size
  )
    invalid();
  return delta.order.map((id) => byId.get(id) ?? invalid());
}

export function applySync(
  previous: CachedLibrary,
  reply: SyncReply,
  syncedAt: string,
  index = libraryIndex(previous),
): CachedLibrary {
  if (reply.type === "unchanged") {
    if (!reply.revision || reply.revision !== previous.syncRevision) invalid();
    return previous;
  }
  let remote: Library;
  if (reply.type === "full") {
    remote = reply.data;
    if (
      !Array.isArray(remote?.conversations) ||
      !Array.isArray(remote.documents) ||
      !Array.isArray(remote.people)
    )
      invalid();
  } else if (reply.type === "delta") {
    if (
      !reply.base ||
      reply.base !== previous.syncRevision ||
      !reply.revision ||
      !reply.changes ||
      !reply.meta
    )
      invalid();
    const changes = reply.changes;
    remote = {
      ...reply.meta,
      conversations: mergeRows(
        previous.conversations,
        () => index.conversations,
        changes.conversations,
        (item) => item.status === "local",
      ),
      documents: mergeRows(
        previous.documents ?? [],
        () => index.documents,
        changes.documents,
      ),
      people: mergeRows(previous.people, () => index.people, changes.people),
      relationships: mergeRows(
        previous.relationships ?? [],
        () => index.relationships,
        changes.relationships,
      ),
    };
  } else return invalid();
  // Keep the exact array on people/document-only edits. Local recordings are
  // outside the remote order, including ones created during this request.
  let conversations = previous.conversations;
  if (remote.conversations !== conversations) {
    const remoteIds = new Set<string>();
    conversations = [];
    for (const item of remote.conversations) {
      if (item.status === "local") continue;
      remoteIds.add(item.id);
      const audioUri =
        item.audioAvailable === false
          ? undefined
          : index.conversations.get(item.id)?.audioUri;
      conversations.push(
        item.audioUri === audioUri ? item : { ...item, audioUri },
      );
    }
    for (const item of previous.conversations) {
      if (item.status === "local" && !remoteIds.has(item.id))
        conversations.push(item);
    }
    conversations.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  return {
    ...remote,
    syncRevision: reply.revision || undefined,
    syncedAt,
    conversations,
  };
}

export function retiredCopies(previous: Library, next: Library) {
  if (previous.conversations === next.conversations) return [];
  const keep = new Set(next.conversations.map((c) => c.audioUri));
  return previous.conversations.flatMap((c) =>
    c.status !== "local" && c.audioUri && !keep.has(c.audioUri)
      ? [c.audioUri]
      : [],
  );
}
