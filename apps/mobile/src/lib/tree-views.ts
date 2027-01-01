import type { LibraryIndex } from "./library-index";
import type { FamilyGraph, Person, Relationship } from "@raices/shared";

export const treeScopes = {
  all: "Árbol completo",
  ancestors: "Ascendientes",
  descendants: "Descendientes",
  close: "Familia cercana",
};
export type TreeFilter = {
  scope: keyof typeof treeScopes;
  generations: number;
  folded: string[];
};
export const initialFilter: TreeFilter = {
  scope: "all",
  generations: 0,
  folded: [],
};

export function visibleFamily(
  people: Person[],
  graph: FamilyGraph,
  start: string,
  filter: TreeFilter,
) {
  const { scope, generations, folded } = filter;
  const edges = new Map<string, Map<string, number>>();
  function connect(a: string, b: string, delta: number) {
    const row = edges.get(a) ?? new Map();
    row.set(b, delta);
    edges.set(a, row);
  }
  for (const [child, parents] of graph.parentsByChild) {
    for (const parent of parents) {
      if (scope !== "descendants") connect(child, parent, -1);
      if (scope !== "ancestors") connect(parent, child, 1);
    }
  }
  if (scope === "all" || scope === "close") {
    for (const [a, b] of [
      ...graph.partners,
      ...graph.siblings,
      ...(scope === "all" ? (graph.formerPartners ?? []) : []),
    ]) {
      connect(a, b, 0);
      connect(b, a, 0);
    }
    if (scope === "close") {
      const parents = graph.parentsByChild.get(start);
      if (parents)
        for (const [child, others] of graph.parentsByChild)
          if (child !== start && [...parents].some((id) => others.has(id)))
            connect(start, child, 0);
    }
  }
  // Build outward layers once. A shared branch survives if another path still reaches it.
  const queue = [start],
    level = new Map([[start, 0]]),
    generation = new Map([[start, 0]]);
  let depth = 0;
  const branches = new Set<string>();
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i],
      distance = level.get(id)!;
    if (scope === "close" && distance) continue;
    for (const [next, delta] of edges.get(id) ?? []) {
      const rank = generation.get(id)! + delta;
      if (!level.has(next)) {
        queue.push(next);
        level.set(next, distance + 1);
        generation.set(next, rank);
        depth = Math.max(depth, Math.abs(rank));
      }
    }
  }
  const visible = new Set([start]),
    stopped = new Set(folded);
  for (const id of queue) {
    if (!visible.has(id)) continue;
    for (const next of edges.get(id)?.keys() ?? []) {
      if (level.get(next) !== level.get(id)! + 1) continue;
      if (generations && Math.abs(generation.get(next)!) > generations)
        continue;
      branches.add(id);
      if (!stopped.has(id)) visible.add(next);
    }
  }
  // Folding one component must leave unrelated families untouched.
  if (scope === "all" && !generations)
    for (const p of people) if (!level.has(p.id)) visible.add(p.id);
  return { visible, branches, depth };
}

// Project the validated graph instead of re-inferring parentage from incomplete evidence.
export function projectGraph(
  graph: FamilyGraph,
  ids: Set<string>,
): FamilyGraph {
  const parentsByChild = new Map<string, Set<string>>();
  for (const [child, parents] of graph.parentsByChild) {
    if (!ids.has(child)) continue;
    const kept = new Set([...parents].filter((id) => ids.has(id)));
    if (kept.size) parentsByChild.set(child, kept);
  }
  const keep = ([a, b]: [string, string]) => ids.has(a) && ids.has(b);
  const partners = graph.partners.filter(keep);
  return {
    ...graph,
    parentsByChild,
    partners,
    marriages: new Set(
      partners
        .map((pair) => [...pair].sort().join("|"))
        .filter((key) => graph.marriages?.has(key)),
    ),
    siblings: graph.siblings.filter(keep),
    halfSiblings: graph.halfSiblings?.filter(keep),
    formerPartners: graph.formerPartners?.filter(keep),
  };
}

export function familyGroups(
  people: Person[],
  index: LibraryIndex,
  id: string,
) {
  const links = index.linksFor(id);
  const close = visibleFamily(people, index.familyGraph, id, {
    ...initialFilter,
    scope: "close",
  }).visible;
  close.delete(id);
  const relatives = new Map<string, Relationship[]>();
  for (const other of close) relatives.set(other, []);
  for (const link of links) {
    const other = link.fromId === id ? link.toId : link.fromId;
    const group = relatives.get(other) ?? [];
    group.push(link);
    relatives.set(other, group);
  }
  return relatives;
}
