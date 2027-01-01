import type {
  ArchiveFile,
  ArchivePlan,
  Conversation,
  StorageReport,
} from "@raices/shared";

export type Outcome = { ok: boolean; message: string };
export type Outcomes = Map<string, Outcome>;
export type Source = ArchiveFile & { uri: string; local?: boolean };
type Item = Pick<
  Conversation,
  | "id"
  | "title"
  | "createdAt"
  | "status"
  | "media"
  | "audioUri"
  | "mimeType"
  | "segments"
>;

export async function changeFavorites(
  selected: readonly string[],
  available: ReadonlyMap<string, unknown>,
  current: ReadonlySet<string>,
  add: boolean,
  persist: (ids: Set<string>) => Promise<void>,
) {
  const results: Outcomes = new Map();
  const next = new Set(current);
  const changed: string[] = [];
  for (const id of new Set(selected)) {
    if (!available.has(id))
      results.set(id, {
        ok: false,
        message: "El recuerdo ya no está disponible.",
      });
    else if (current.has(id) === add)
      results.set(id, {
        ok: true,
        message: add
          ? "Ya estaba en favoritos."
          : "Ya estaba fuera de favoritos.",
      });
    else {
      if (add) next.add(id);
      else next.delete(id);
      changed.push(id);
    }
  }
  if (changed.length) {
    try {
      await persist(next);
      for (const id of changed)
        results.set(id, {
          ok: true,
          message: add ? "Añadido a favoritos." : "Quitado de favoritos.",
        });
    } catch {
      for (const id of changed)
        results.set(id, {
          ok: false,
          message: "No se pudo guardar el cambio.",
        });
    }
  }
  return results;
}

// A selective archive must not carry account data, other memories, linked people,
// internal URIs, interview originals or documents (even if their IDs coincide).
export async function prepareSelection(
  ids: readonly string[],
  items: readonly Item[],
  remote: ArchivePlan | null,
  inventory: StorageReport | null,
  size: (uri: string) => Promise<number | null>,
  check: () => void,
) {
  const current = new Map(items.map((item) => [item.id, item]));
  const allowed = new Map(remote?.data.conversations.map((c) => [c.id, c]));
  const files = new Map(
    remote?.files
      .filter((f) => f.kind === "audio" && !f.excluded)
      .map((f) => [f.id, f]),
  );
  const known = new Map(
    inventory?.files.filter((f) => f.kind === "audio").map((f) => [f.id, f]),
  );
  const results: Outcomes = new Map();
  const sources: Source[] = [];
  const conversations = [];
  for (const id of new Set(ids)) {
    check();
    const item = current.get(id);
    const skip = (message: string) => results.set(id, { ok: false, message });
    if (!item) {
      skip("El recuerdo ya no está disponible.");
      continue;
    }
    if (item.media?.policy === "exclude" || known.get(id)?.excluded) {
      skip("Excluido de las copias por sus permisos.");
      continue;
    }
    const local = item.status === "local" && !known.has(id) && !allowed.has(id);
    const record = local ? item : allowed.get(id);
    if (
      !record ||
      !("title" in record) ||
      typeof record.title !== "string" ||
      !("createdAt" in record) ||
      typeof record.createdAt !== "string" ||
      !("segments" in record) ||
      !Array.isArray(record.segments)
    ) {
      skip("Sin permiso de copia o ya no disponible.");
      continue;
    }
    const audio = files.get(id);
    if (local) {
      const uri = item.audioUri;
      const bytes = uri ? await size(uri).catch(() => null) : null;
      check();
      if (!uri || !bytes) {
        skip("No se pudo leer el audio local.");
        continue;
      }
      sources.push({
        id,
        uri,
        kind: "audio",
        local: true,
        mime: item.mimeType || "audio/mp4",
        size: bytes,
        excluded: false,
      });
    } else if (audio) {
      const { url, ...file } = audio;
      sources.push({ ...file, uri: url });
    } else if (known.has(id) || !record.segments.length) {
      skip("No hay audio ni transcripción disponibles para copiar.");
      continue;
    }
    const segments = record.segments.map(({ start, end, text }) => ({
      start,
      end,
      text,
    }));
    conversations.push({
      id,
      title: record.title,
      createdAt: record.createdAt,
      segments,
    });
    results.set(id, {
      ok: true,
      message:
        local || audio
          ? segments.length
            ? "Audio y transcripción en el ZIP."
            : "Audio en el ZIP."
          : "Solo transcripción en el ZIP.",
    });
  }
  return { results, sources, conversations };
}
