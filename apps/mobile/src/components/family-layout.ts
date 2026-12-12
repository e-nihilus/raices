import type { Person } from "@raices/shared";
import type { FamilyGraph } from "./family-graph";

type Point = { x: number; y: number };

export function realMapLayout(people: Person[], graph: FamilyGraph) {
  const level = new Map(people.map((person) => [person.id, 0]));
  // Keep known co-parents and partners together on the same generation.
  const pairs = [...graph.partners];
  for (const parents of graph.parentsByChild.values()) {
    const ids = [...parents];
    if (ids.length === 2) pairs.push([ids[0], ids[1]]);
  }
  for (let pass = 0; pass < people.length; pass++) {
    let changed = false;
    for (const [a, b] of pairs) {
      const rank = Math.max(level.get(a) || 0, level.get(b) || 0);
      if (level.get(a) !== rank || level.get(b) !== rank) changed = true;
      level.set(a, rank);
      level.set(b, rank);
    }
    for (const [child, parents] of graph.parentsByChild) {
      for (const parent of parents) {
        const next = Math.min(people.length, (level.get(parent) || 0) + 1);
        if (next > (level.get(child) || 0)) {
          level.set(child, next);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  const rows = new Map<number, Person[]>();
  for (const person of people) {
    const rank = level.get(person.id) || 0;
    rows.set(rank, [...(rows.get(rank) || []), person]);
  }
  // Keep siblings in one block; put partners from adjacent blocks at their shared edge.
  for (const [rank, row] of rows) {
    const groups = new Map<string, Person[]>();
    for (const person of row) {
      const parents = [...(graph.parentsByChild.get(person.id) || [])].sort();
      const key = parents.length ? parents.join("|") : `person:${person.id}`;
      groups.set(key, [...(groups.get(key) || []), person]);
    }
    const blocks = [...groups.values()];
    for (const block of blocks) block.sort((a, b) => a.name.localeCompare(b.name, "es"));
    blocks.sort((a, b) => a[0].name.localeCompare(b[0].name, "es"));
    for (const [a, b] of pairs) {
      const left = blocks.findIndex((block) => block.some((p) => p.id === a));
      const right = blocks.findIndex((block) => block.some((p) => p.id === b));
      if (left < 0 || right < 0 || left === right) continue;
      if (Math.abs(left - right) > 1) {
        const [block] = blocks.splice(right, 1);
        const currentLeft = blocks.findIndex((group) => group.some((p) => p.id === a));
        blocks.splice(currentLeft + 1, 0, block);
      }
      const ai = blocks.findIndex((block) => block.some((p) => p.id === a));
      const bi = blocks.findIndex((block) => block.some((p) => p.id === b));
      const move = (block: Person[], id: string, last: boolean) => {
        const index = block.findIndex((person) => person.id === id);
        const [person] = block.splice(index, 1);
        if (last) block.push(person); else block.unshift(person);
      };
      move(blocks[ai], a, ai < bi);
      move(blocks[bi], b, bi < ai);
    }
    rows.set(rank, blocks.flat());
  }
  // Align each parent group over its children, working from younger generations up.
  // Otherwise two correctly grouped sibling branches can still cross and overlap.
  for (const rank of [...rows.keys()].sort((a, b) => b - a)) {
    const row = rows.get(rank)!;
    const positions = new Map<string, number>();
    for (const [otherRank, otherRow] of rows) {
      if (otherRank <= rank) continue;
      otherRow.forEach((person, index) => positions.set(person.id, (index + 1) / (otherRow.length + 1)));
    }
    const original = new Map(row.map((person, index) => [person.id, (index + 1) / (row.length + 1)]));
    const scores = new Map(row.map((person) => {
      const children = [...graph.parentsByChild].filter(([, parents]) => parents.has(person.id)).map(([child]) => positions.get(child)).filter((value): value is number => value !== undefined);
      return [person.id, children.length ? children.reduce((a, b) => a + b, 0) / children.length : original.get(person.id)!];
    }));
    const blocks = new Map<string, Person[]>();
    for (const person of row) {
      const parents = [...(graph.parentsByChild.get(person.id) || [])].sort();
      const key = parents.length ? parents.join("|") : `person:${person.id}`;
      blocks.set(key, [...(blocks.get(key) || []), person]);
    }
    const ordered = [...blocks.values()];
    const score = (block: Person[]) => block.reduce((sum, person) => sum + scores.get(person.id)!, 0) / block.length;
    ordered.sort((a, b) => score(a) - score(b));
    rows.set(rank, ordered.flat());
  }
  const widest = Math.max(1, ...[...rows.values()].map((row) => row.length));
  const width = Math.max(720, widest * 190 + 120);
  const height = Math.max(430, (Math.max(0, ...rows.keys()) + 1) * 240 + 110);
  const positions: Record<string, Point> = {};
  for (const [rank, row] of rows) {
    const spacing = width / (row.length + 1);
    row.forEach((person, index) => {
      positions[person.id] = { x: spacing * (index + 1), y: 100 + rank * 240 };
    });
  }
  return { positions, width, height };
}


const NODE_WIDTH = 142;
const NODE_HEIGHT = 112;

export function realFamilySegments(graph: FamilyGraph, positions: Record<string, Point>) {
  type Segment = { x1: number; y1: number; x2: number; y2: number };
  const segments: Segment[] = [];
  const couples = new Set<string>();
  const addCouple = (a: string, b: string) => {
    const key = [a, b].sort().join("|");
    const first = positions[a];
    const second = positions[b];
    if (couples.has(key) || !first || !second || first.y !== second.y) return;
    couples.add(key);
    segments.push({
      x1: Math.min(first.x, second.x) + NODE_WIDTH / 2,
      y1: first.y + NODE_HEIGHT / 2,
      x2: Math.max(first.x, second.x) - NODE_WIDTH / 2,
      y2: first.y + NODE_HEIGHT / 2,
    });
  };
  graph.partners.forEach(([a, b]) => addCouple(a, b));
  const families = new Map<string, { parents: string[]; children: string[] }>();
  for (const [child, parentIds] of graph.parentsByChild) {
    const parents = [...parentIds].sort();
    const key = parents.join("|");
    const family = families.get(key) || { parents, children: [] };
    family.children.push(child);
    families.set(key, family);
  }
  for (const { parents, children } of families.values()) {
    const parentPoints = parents.map((id) => positions[id]).filter(Boolean);
    const childPoints = children.map((id) => positions[id]).filter(Boolean);
    if (!parentPoints.length || !childPoints.length) continue;
    if (parents.length === 2) addCouple(parents[0], parents[1]);
    const x =
      parentPoints.reduce((sum, point) => sum + point.x, 0) /
      parentPoints.length;
    const startY =
      parents.length === 2 && parentPoints[0].y === parentPoints[1].y
        ? parentPoints[0].y + NODE_HEIGHT / 2
        : Math.max(...parentPoints.map((point) => point.y)) + NODE_HEIGHT;
    const barY =
      (Math.max(...parentPoints.map((point) => point.y + NODE_HEIGHT)) +
        Math.min(...childPoints.map((point) => point.y))) /
      2;
    segments.push({ x1: x, y1: startY, x2: x, y2: barY });
    segments.push({
      x1: Math.min(x, ...childPoints.map((point) => point.x)),
      y1: barY,
      x2: Math.max(x, ...childPoints.map((point) => point.x)),
      y2: barY,
    });
    childPoints.forEach((point) =>
      segments.push({ x1: point.x, y1: barY, x2: point.x, y2: point.y }),
    );
  }
  return segments;
}
