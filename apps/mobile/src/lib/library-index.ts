import { familyGraph, normalizeName } from "@raices/shared";
import { kinshipLabels } from "../components/family-kinship";
import { homonymLabels } from "./person-labels";
import { createMemorySearch } from "./memory-filters";
import type {
  Conversation,
  FamilyDocument,
  Library,
  Relationship,
} from "@raices/shared";

export function byId<T extends { id: string }>(
  rows: readonly T[],
): ReadonlyMap<string, T> {
  const result = new Map<string, T>();
  for (const row of rows) if (!result.has(row.id)) result.set(row.id, row);
  return result;
}

function lazy<T>(build: () => T) {
  let value: T | undefined;
  return () => (value ??= build());
}

function sourceIndex<T extends object, R extends { id: string }>(
  select: (item: T) => R[],
) {
  const cache = new WeakMap<T, ReadonlyMap<string, R>>();
  return (item: T) => {
    let rows = cache.get(item);
    if (!rows) {
      rows = byId(select(item));
      cache.set(item, rows);
    }
    return rows;
  };
}

function incidentLinks(links: Relationship[]) {
  const groups = new Map<string, Relationship[]>();
  for (const link of links) {
    const append = (id: string) => {
      const group = groups.get(id);
      if (group) group.push(link);
      else groups.set(id, [link]);
    };
    append(link.fromId);
    if (link.toId !== link.fromId) append(link.toId);
  }
  return groups;
}

// All lookups belong to one immutable snapshot. Keep the indexes out of the
// serialized library and only build the ones actually read by the caller.
export function libraryIndex(data: Library, search = createMemorySearch()) {
  const people = lazy(() => byId(data.people));
  const conversations = lazy(() => byId(data.conversations));
  const documents = lazy(() => byId(data.documents ?? []));
  const relationships = lazy(() => byId(data.relationships ?? []));
  const incident = lazy(() => incidentLinks(data.relationships ?? []));
  const graph = lazy(() => familyGraph(data.people, data.relationships ?? []));
  const kinship = lazy(() =>
    kinshipLabels(
      data.referencePersonId,
      data.relationships ?? [],
      graph(),
      data.genderOverrides,
    ),
  );
  const duplicateNames = lazy(() => {
    const seen = new Map<string, string>(),
      repeated = new Set<string>();
    for (const { name } of data.people) {
      const key = normalizeName(name);
      const first = seen.get(key);
      if (first !== undefined) {
        repeated.add(first);
        repeated.add(name);
      } else seen.set(key, name);
    }
    return repeated;
  });
  const labels = lazy(() =>
    duplicateNames().size
      ? homonymLabels(data, duplicateNames(), kinship())
      : new Map<string, string>(),
  );
  // Source objects are the keys, not raw IDs. An audio and a document may
  // have both the same source ID and the same claim ID.
  const audioClaims = sourceIndex((item: Conversation) => item.claims);
  const documentClaims = sourceIndex((item: FamilyDocument) => item.claims);
  const segments = sourceIndex((item: Conversation) => item.segments);
  function claims(item: Conversation | FamilyDocument) {
    return "segments" in item ? audioClaims(item) : documentClaims(item);
  }
  const claimPositions = new WeakMap<Conversation, Map<string, number>>();
  // Event IDs may be in a different order than the original claims.
  function firstClaim(item: Conversation, ids: string[]) {
    if (ids.length < 2)
      return ids.length ? audioClaims(item).get(ids[0]) : undefined;
    let positions = claimPositions.get(item);
    if (!positions) {
      positions = new Map(item.claims.map((claim, i) => [claim.id, i]));
      claimPositions.set(item, positions);
    }
    let first = Infinity;
    for (const id of ids)
      first = Math.min(first, positions.get(id) ?? Infinity);
    return item.claims[first];
  }
  const byClaim = lazy(() => {
    const groups = new Map<string, number[]>();
    data.relationships?.forEach((link, position) => {
      const group = groups.get(link.claimId);
      if (group) group.push(position);
      else groups.set(link.claimId, [position]);
    });
    return groups;
  });
  return {
    matchesMemory(memory: Conversation, term: string) {
      return search(memory, term, people());
    },
    get people() {
      return people();
    },
    get conversations() {
      return conversations();
    },
    get documents() {
      return documents();
    },
    get relationships() {
      return relationships();
    },
    get familyGraph() {
      return graph();
    },
    get kinship() {
      return kinship();
    },
    personName(id: string) {
      return labels().get(id) ?? people().get(id)?.name;
    },
    personOption(id: string, showKinship = false) {
      const person = people().get(id);
      if (!person) return "";
      return (
        labels().get(id) ??
        [person.name, showKinship && kinship().get(id), ...person.aliases]
          .filter(Boolean)
          .join(" · ")
      );
    },
    get duplicateNames() {
      return duplicateNames();
    },
    linksFor(id: string): readonly Relationship[] {
      return incident().get(id) ?? [];
    },
    claims,
    documentClaims,
    segments,
    firstClaim,
    // Legacy recordings have no evidenceLinks. Retain the global link order.
    linksForClaims(item: Conversation | FamilyDocument) {
      const positions: number[] = [];
      const links = data.relationships ?? [];
      for (const id of claims(item).keys()) {
        const matches = byClaim().get(id);
        if (matches) positions.push(...matches);
      }
      return positions.sort((a, b) => a - b).map((i) => links[i]);
    },
  };
}
export type LibraryIndex = ReturnType<typeof libraryIndex>;

// One reader per mounted provider, including a separate scope for the demo.
export function createLibraryReader() {
  let owner: string | null | undefined;
  let cache = new WeakMap<Library, LibraryIndex>();
  let search = createMemorySearch();
  return (account: string | null, data: Library) => {
    if (owner !== account) {
      owner = account;
      cache = new WeakMap();
      search = createMemorySearch();
    }
    let index = cache.get(data);
    if (!index) {
      index = libraryIndex(data, search);
      cache.set(data, index);
    }
    return index;
  };
}
