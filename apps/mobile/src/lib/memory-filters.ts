import type { Conversation, ConversationStatus, Person } from "@raices/shared";

const memoryFilters = [
  ["all", "Todos"],
  ["ready", "Listos"],
  ["local", "En este dispositivo"],
  ["processing", "Procesando"],
  ["failed", "Requieren atención"],
] as const;

export type MemoryFilter = (typeof memoryFilters)[number][0];

const groupByStatus: Record<
  ConversationStatus,
  Exclude<MemoryFilter, "all">
> = {
  ready: "ready",
  local: "local",
  queued: "processing",
  transcribing: "processing",
  extracting: "processing",
  failed: "failed",
};

export function groupMemories<T extends { status: ConversationStatus }>(
  memories: readonly T[],
) {
  const groups: Record<Exclude<MemoryFilter, "all">, T[]> = {
    ready: [],
    local: [],
    processing: [],
    failed: [],
  };
  for (const memory of memories) {
    groups[groupByStatus[memory.status]].push(memory);
  }
  const filters = memoryFilters.filter(
    ([key]) => key === "all" || groups[key].length > 0,
  );
  return { groups: { all: memories, ...groups }, filters };
}

type SearchableMemory = Pick<
  Conversation,
  "status" | "title" | "summary" | "segments" | "participantIds"
>;

// Fold accents without rewriting every space in long transcripts. Keep
// substring matching, including phrases spanning consecutive segments.
export function searchText(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// Each account owns its cache. Unchanged objects survive incremental sync,
// and removing a record does not leave a strong reference to its private text.
export function createMemorySearch() {
  const texts = new WeakMap<SearchableMemory, string>();
  const names = new WeakMap<Person, string[]>();

  return (
    memory: SearchableMemory,
    term: string,
    people?: ReadonlyMap<string, Person>,
  ) => {
    let text = texts.get(memory);
    if (text === undefined) {
      text = searchText(
        [
          memory.title,
          memory.summary,
          ...memory.segments.map((s) => s.text),
        ].join(" "),
      );
      texts.set(memory, text);
    }
    if (text.includes(term)) return true;
    // Resolve against the current snapshot, even if only a person changed.
    for (const id of memory.participantIds ?? []) {
      const person = people?.get(id);
      if (!person) continue;
      let variants = names.get(person);
      if (!variants) {
        variants = [person.name, ...person.aliases].map(searchText);
        names.set(person, variants);
      }
      if (variants.some((name) => name.includes(term))) return true;
    }
    return false;
  };
}

export function memoryResults<T extends SearchableMemory>(
  groups: Record<MemoryFilter, readonly T[]>,
  filter: MemoryFilter,
  query: string,
  search: (memory: T, term: string) => boolean = createMemorySearch(),
) {
  const term = searchText(query).trim();
  const matches = (c: T) => search(c, term);
  const list = term ? groups[filter].filter(matches) : groups[filter];
  if (!groups.all.length) return { list, state: "empty" } as const;
  if (list.length) {
    const clear = filter === "all" && !term && !groups.failed.length;
    return { list, state: clear ? "noFailures" : "results" } as const;
  }
  const elsewhere =
    filter !== "all" &&
    groups.all.some(
      (c) => groupByStatus[c.status] !== filter && (!term || matches(c)),
    );
  return { list, state: elsewhere ? "filtered" : "noMatch" } as const;
}

// Build excerpts only for visible results. Keep the original accents and case.
export function memoryExcerpt(
  memory: SearchableMemory,
  query: string,
  people: ReadonlyMap<string, Person>,
) {
  const term = searchText(query).trim();
  if (!term) return;
  function excerpt(source: string) {
    const text = source.normalize("NFC");
    const offset = searchText(text).indexOf(term);
    if (offset < 0) return;
    const from = Math.max(0, offset - 46),
      to = offset + term.length + 62;
    return (
      (from ? "…" : "") +
      text.slice(from, to).trim() +
      (to < text.length ? "…" : "")
    );
  }
  const header = excerpt(memory.title) ?? excerpt(memory.summary);
  if (header) return header;
  const transcript = memory.segments.map((s) => s.text).join(" ");
  const quote = excerpt(transcript);
  if (quote) return quote;
  for (const id of memory.participantIds ?? []) {
    const person = people.get(id);
    if (!person) continue;
    const match = [person.name, ...person.aliases].find((name) =>
      searchText(name).includes(term),
    );
    if (match)
      return match === person.name ? person.name : person.name + " · " + match;
  }
  // Legacy searches can span title, summary and transcript boundaries.
  return excerpt([memory.title, memory.summary, transcript].join(" "))?.replace(
    / {2,}/g,
    " · ",
  );
}
