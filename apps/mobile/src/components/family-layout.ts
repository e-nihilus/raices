import { coupleKey, createsAncestryCycle, type Person } from "@raices/shared";
import type { FamilyGraph } from "./family-graph";

type Point = { x: number; y: number };

/** Keep part of a short map visible while allowing it to move vertically. */
export function boundVerticalTranslation(y: number, viewportHeight: number, contentHeight: number): number {
  if (contentHeight > viewportHeight) return Math.min(60, Math.max(viewportHeight - contentHeight - 60, y));
  const visible = Math.min(80, viewportHeight, contentHeight);
  return Math.min(viewportHeight - visible, Math.max(visible - contentHeight, y));
}

export function realMapLayout(people: Person[], graph: FamilyGraph, compact = false) {
  const pairsByKey = new Map<string, [string, string]>();
  const addPair = (a: string, b: string) => {
    const pair = [a, b].sort() as [string, string];
    pairsByKey.set(JSON.stringify(pair), pair);
  };
  for (const [a, b] of [...graph.partners,...(graph.formerPartners??[])]) addPair(a, b);
  for (const parents of graph.parentsByChild.values()) {
    const [a, b] = parents;
    if (parents.size === 2 && !createsAncestryCycle(graph.parentsByChild, a, b) && !createsAncestryCycle(graph.parentsByChild, b, a)) addPair(a, b);
  }
  const pairs = [...pairsByKey.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, pair]) => pair);
  // Collapse same-generation groups only when the parent/child constraints
  // still form a DAG. Parentage takes priority over visual alignment.
  const groupOf = new Map(people.map((p) => [p.id, p.id]));
  const ancestors = new Map<string, Set<string>>();
  for (const [child, parents] of graph.parentsByChild) ancestors.set(child, new Set(parents));
  const siblings = graph.siblings.map(([a, b]) => [a, b].sort()).sort(([a,b], [c,d]) => a.localeCompare(c) || b.localeCompare(d));
  for (const [a, b] of [...pairs, ...siblings]) {
    const first = groupOf.get(a)!, second = groupOf.get(b)!;
    if (first === second || createsAncestryCycle(ancestors, first, second) || createsAncestryCycle(ancestors, second, first)) continue;
    const merged = new Set([...(ancestors.get(first) || []), ...(ancestors.get(second) || [])]);
    ancestors.delete(second);
    ancestors.set(first, merged);
    for (const parents of ancestors.values()) if (parents.delete(second)) parents.add(first);
    for (const [id, group] of groupOf) if (group === second) groupOf.set(id, first);
  }
  const ranks = new Map<string, number>();
  const children = new Map<string, string[]>();
  const pending = new Map<string, number>();
  const ready: string[] = [];
  for (const group of new Set(groupOf.values())) {
    const parents = ancestors.get(group) || new Set<string>();
    pending.set(group, parents.size);
    if (!parents.size) ready.push(group);
    for (const parent of parents) {
      const list = children.get(parent) || [];
      list.push(group);
      children.set(parent, list);
    }
  }
  while (ready.length) {
    const group = ready.pop()!;
    for (const child of children.get(group) || []) {
      ranks.set(child, Math.max(ranks.get(child) || 0, (ranks.get(group) || 0) + 1));
      pending.set(child, pending.get(child)! - 1);
      if (!pending.get(child)) ready.push(child);
    }
  }
  const rows = new Map<number, Person[]>();
  for (const person of people) {
    const rank = ranks.get(groupOf.get(person.id)!) || 0;
    const row = rows.get(rank);
    if (row) row.push(person);
    else rows.set(rank, [person]);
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
    for (const block of blocks) block.sort((a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
    blocks.sort((a, b) => a[0].name.localeCompare(b[0].name, "es") || a[0].id.localeCompare(b[0].id));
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
  const childrenByParent = new Map<string, string[]>();
  for (const [child, parents] of graph.parentsByChild) {
    for (const parent of parents) {
      const group = childrenByParent.get(parent);
      if (group) group.push(child);
      else childrenByParent.set(parent, [child]);
    }
  }
  // Align each parent group over its children, working from younger generations up.
  // Otherwise two correctly grouped sibling branches can still cross and overlap.
  const childPositions = new Map<string, number>();
  for (const rank of [...rows.keys()].sort((a, b) => b - a)) {
    const row = rows.get(rank)!;
    const original = new Map(row.map((person, index) => [person.id, (index + 1) / (row.length + 1)]));
    const scores = new Map(row.map((person) => {
      const children = (childrenByParent.get(person.id) ?? []).map(child => childPositions.get(child)).filter((value): value is number => value !== undefined);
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
    const sorted = ordered.flat();
    rows.set(rank, sorted);
    sorted.forEach((person, i) => childPositions.set(person.id, (i + 1) / (sorted.length + 1)));
  }
  const active=new Set(graph.partners.map(pair=>[...pair].sort().join("|")));
  const neighbours=new Map<string,Set<string>>();
  for(const [a,b] of pairs){
    if(!neighbours.has(a))neighbours.set(a,new Set());
    if(!neighbours.has(b))neighbours.set(b,new Set());
    neighbours.get(a)!.add(b);neighbours.get(b)!.add(a);
  }
  // Alignment can change which side a partner is on. Reorient sibling blocks
  // after sorting so a sibling cannot end up between the parents of a child.
  for (const [rank, row] of rows) {
    const blocks = new Map<string, Person[]>();
    for (const person of row) {
      const parents = [...(graph.parentsByChild.get(person.id) || [])].sort();
      const key = parents.length ? parents.join("|") : `person:${person.id}`;
      blocks.set(key, [...(blocks.get(key) || []), person]);
    }
    const ordered = [...blocks.values()];
    // Compact connected blocks after centering. Keep unrelated names outside
    // a couple and put the shared parent in the middle of a blended family.
    const hubs=ordered.filter(block=>block.length===1&&neighbours.has(block[0].id))
      .sort((a,b)=>neighbours.get(b[0].id)!.size-neighbours.get(a[0].id)!.size);
    const placed=new Set<string>();
    for(const hub of hubs){
      const id=hub[0].id;
      if(placed.has(id))continue;
      const adjacent=ordered.filter(block=>block.length===1&&!placed.has(block[0].id)&&neighbours.get(id)!.has(block[0].id));
      if(!adjacent.length)continue;
      const priority=(block:Person[])=>Number(active.has([id,block[0].id].sort().join("|")));
      adjacent.sort((a,b)=>priority(a)-priority(b));
      const first=adjacent.pop()!;
      const near=[...adjacent,hub,first];
      const index=Math.max(0,Math.round(near.reduce((sum,b)=>sum+ordered.indexOf(b),0)/near.length-(near.length-1)/2));
      for(const block of near){placed.add(block[0].id);ordered.splice(ordered.indexOf(block),1)}
      ordered.splice(index,0,...near);
    }
    const blockOf = new Map<string, number>();
    if (pairs.length) ordered.forEach((block, i) => {
      for (const person of block) blockOf.set(person.id, i);
    });
    for (const [a, b] of pairs) {
      const ai = blockOf.get(a) ?? -1;
      const bi = blockOf.get(b) ?? -1;
      if (ai < 0 || bi < 0 || Math.abs(ai - bi) !== 1) continue;
      const move = (block: Person[], id: string, last: boolean) => {
        const [person] = block.splice(block.findIndex((item) => item.id === id), 1);
        if (last) block.push(person); else block.unshift(person);
      };
      move(ordered[ai], a, ai < bi);
      move(ordered[bi], b, bi < ai);
    }
    // Centering by children can strand a partner outside a sibling group.
    // Move only the unattached card, preserving the order of the other branches.
    const aligned = ordered.flat();
    for (const block of hubs) {
      const person = block[0];
      const links = neighbours.get(person.id)!;
      if (placed.has(person.id) || links.size !== 1) continue;
      const [partner] = links;
      const group = blockOf.get(partner);
      if (group === undefined || ordered[group].length < 2) continue;
      if (!active.has([person.id, partner].sort().join("|"))) continue;
      const from = aligned.indexOf(person);
      const to = aligned.findIndex((item) => item.id === partner);
      if (Math.abs(from - to) <= 1) continue;
      aligned.splice(from, 1);
      aligned.splice(from < to ? to - 1 : to + 1, 0, person);
    }
    rows.set(rank, aligned);
  }
  const widest = Math.max(1, ...[...rows.values()].map((row) => row.length));
  const width = Math.max(720, widest * 190 + 120);
  const step = compact ? 200 : 240;
  const height = Math.max(430, Math.max(0, ...rows.keys()) * step + 350);
  const positions: Record<string, Point> = {};
  const spacing = compact ? 166 : 190;
  // Plan whole branches before assigning coordinates. Two spouses can
  // connect sibling groups whose parents must flank the same child block.
  const generations = new Map<number, Person[][]>();
  const branchCenter = new Map<string, number>();
  const childOrder = new Map<string, number>();
  for (const [rank, row] of [...rows].sort(([a], [b]) => b - a)) {
    const groups = new Map(row.map(({ id }) => [id, id]));
    function root(id: string): string {
      while (groups.get(id) !== id) id = groups.get(id)!;
      return id;
    }
    function join(a: string, b: string) {
      if (groups.has(a) && groups.has(b)) groups.set(root(a), root(b));
    }
    for (const [a, b] of [...pairs, ...siblings]) join(a, b);
    const firstChild = new Map<string, string>();
    for (const { id } of row) {
      const parents = graph.parentsByChild.get(id);
      if (!parents?.size) continue;
      const key = [...parents].sort().join("|");
      join(id, firstChild.get(key) ?? id);
      firstChild.set(key, id);
    }
    const units = new Map<string, Person[]>();
    for (const person of row) {
      const key = root(person.id);
      if (!units.has(key)) units.set(key, []);
      units.get(key)!.push(person);
    }
    const planned = [...units.values()].map((members) => {
      const descendants = members.flatMap(({ id }, index) =>
        (childrenByParent.get(id) ?? []).map((child) => ({
          index, center: branchCenter.get(child)!, order: childOrder.get(child)!,
        })),
      );
      const fallback = (row.indexOf(members[0]) + members.length / 2) / row.length;
      const mean = (field: "center" | "order") => descendants.length
        ? descendants.reduce((sum, item) => sum + item[field], 0) / descendants.length
        : fallback;
      const center = mean("center");
      // Mirror a household when its child branches run in the opposite direction.
      if (descendants.reduce((sum, item) => sum + item.index * (item.center - center), 0) < -1e-8)
        members.reverse();
      return { members, center, order: mean("order") };
    });
    planned.sort((a, b) => a.center - b.center || a.order - b.order);
    let cursor = 0;
    for (const { members } of planned) {
      const center = (cursor + members.length / 2) / row.length;
      for (const { id } of members) {
        branchCenter.set(id, center);
        childOrder.set(id, (cursor++ + 0.5) / row.length);
      }
    }
    generations.set(rank, planned.map(({ members }) => members));
  }
  for (const [rank, units] of [...generations].reverse()) {
    const row = units.flat();
    const blocks = units.map((members) => {
      const mid = (members.length - 1) / 2;
      const anchors: { index: number; center: number }[] = [];
      members.forEach(({ id }, index) => {
        const parents = [...(graph.parentsByChild.get(id) ?? [])]
          .map((parent) => positions[parent]?.x)
          .filter((x) => x !== undefined);
        if (parents.length) {
          const center = parents.reduce((sum, x) => sum + x, 0) / parents.length;
          anchors.push({ index, center });
        }
      });
      if (!anchors.length) {
        const offset = row.indexOf(members[0]) + mid - (row.length - 1) / 2;
        return { members, center: width / 2 + offset * spacing };
      }
      const mean = anchors.reduce((sum, item) => sum + item.center, 0) / anchors.length;
      const reverse = !members.some(({ id }) => childrenByParent.has(id)) &&
        anchors.reduce((sum, item) => sum + item.index * (item.center - mean), 0) < -1e-8;
      if (reverse) members.reverse();
      const shift = anchors.reduce((sum, item) => sum + mid - item.index, 0) / anchors.length;
      return { members, center: mean + shift * spacing * (reverse ? -1 : 1) };
    });
    if (!row.some(({ id }) => childrenByParent.has(id)))
      blocks.sort((a, b) => a.center - b.center);
    // Pool overlapping blocks at their mean offset from a tightly packed row.
    const runs: { offset: number; members: Person[] }[] = [];
    let count = 0;
    for (const { members, center } of blocks) {
      const run = { members, offset: center - (count + (members.length - 1) / 2) * spacing };
      count += members.length;
      while (runs.length && runs[runs.length - 1].offset > run.offset) {
        const prev = runs.pop()!;
        const total = prev.members.length + run.members.length;
        run.offset += (prev.offset - run.offset) * prev.members.length / total;
        run.members = prev.members.concat(run.members);
      }
      runs.push(run);
    }
    let index = 0;
    for (const run of runs) {
      const offset = Math.max(90, Math.min(run.offset, width - 90 - (row.length - 1) * spacing));
      for (const { id } of run.members)
        positions[id] = { x: offset + index++ * spacing, y: 100 + rank * step };
    }
  }
  return { positions, width, height };
}


export const NODE_WIDTH = 142;
export const NODE_HEIGHT = 112;

export function realFamilySegments(graph: FamilyGraph, positions: Record<string, Point>, moved?: ReadonlySet<string>) {
  type Segment = { x1: number; y1: number; x2: number; y2: number; partner?: boolean; former?:boolean; marker?: "heart" | "rings" | "broken" };
  const segments: Segment[] = [];
  const couples = new Set<string>();
  const pairLineY = (a: string, b: string) => {
    const first = positions[a], second = positions[b];
    if (!first || !second || first.y !== second.y) return null;
    const left = Math.min(first.x, second.x), right = Math.max(first.x, second.x);
    const obstructed = Object.entries(positions).some(([id, point]) => id !== a && id !== b && point.y === first.y && point.x > left && point.x < right);
    return first.y + (obstructed ? NODE_HEIGHT + 16 : NODE_HEIGHT / 2);
  };
  const marker = (a:string, b:string, former:boolean) =>
    former ? "broken" : graph.marriages?.has(coupleKey(a,b)) ? "rings" : "heart";
  const addCouple = (a: string, b: string, partner = false, former=false) => {
    const key = [a, b].sort().join("|");
    const first = positions[a];
    const second = positions[b];
    const y = pairLineY(a, b);
    if (!first || !second) return null;
    // A manually positioned couple can be on different rows. Their shared
    // children still attach to the midpoint of the union.
    if (y === null && (moved?.has(a) || moved?.has(b))) {
      if (!couples.has(key)) {
        couples.add(key);
        segments.push({
          partner, former, marker: partner ? marker(a,b,former) : undefined,
          x1:first.x, y1:first.y + NODE_HEIGHT / 2,
          x2:second.x, y2:second.y + NODE_HEIGHT / 2,
        });
      }
      return (first.y + second.y + NODE_HEIGHT) / 2;
    }
    if (y === null) return null;
    if (couples.has(key)) return y;
    couples.add(key);
    const routedBelow = y > first.y + NODE_HEIGHT;
    if (routedBelow) {
      segments.push({ partner, former, x1: first.x, y1: first.y + NODE_HEIGHT, x2: first.x, y2: y });
      segments.push({ partner, former, x1: second.x, y1: second.y + NODE_HEIGHT, x2: second.x, y2: y });
    }
    segments.push({
      partner, former, marker: partner ? marker(a,b,former) : undefined,
      x1: Math.min(first.x, second.x) + (routedBelow ? 0 : NODE_WIDTH / 2),
      y1: y,
      x2: Math.max(first.x, second.x) - (routedBelow ? 0 : NODE_WIDTH / 2),
      y2: y,
    });
    return y;
  };
  // For a cross-generation couple, use the outer margin, clear of the cards.
  const margin = Math.min(...Object.values(positions).map((p) => p.x)) - NODE_WIDTH / 2 - 20;
  [...graph.partners,...(graph.formerPartners??[])].forEach(([a, b],i) => {
    const former=i>=graph.partners.length;
    if (addCouple(a, b, true,former) !== null) return;
    const first = positions[a], second = positions[b];
    if (!first || !second) return;
    const y1 = first.y - 18, y2 = second.y - 18;
    segments.push(
      { partner: true, former, x1: first.x, y1: first.y, x2: first.x, y2: y1 },
      { partner: true, former, x1: margin, y1, x2: first.x, y2: y1 },
      { partner: true, former, marker: marker(a,b,former), x1: margin, y1, x2: margin, y2 },
      { partner: true, former, x1: margin, y1: y2, x2: second.x, y2 },
      { partner: true, former, x1: second.x, y1: y2, x2: second.x, y2: second.y },
    );
  });
  const families = new Map<string, { parents: string[]; children: string[] }>();
  for (const [child, parentIds] of graph.parentsByChild) {
    const parents = [...parentIds].sort();
    const key = parents.join("|");
    const family = families.get(key) || { parents, children: [] };
    family.children.push(child);
    families.set(key, family);
  }
  const bars: { x: number; left: number; right: number; top: number; bottom: number; startY: number; childPoints: Point[] }[] = [];
  for (const { parents, children } of families.values()) {
    const parentPoints = parents.map((id) => positions[id]).filter(Boolean);
    const childPoints = children.map((id) => positions[id]).filter(Boolean);
    if (!parentPoints.length || !childPoints.length) continue;
    const coupleY = parents.length === 2 ? addCouple(parents[0], parents[1]) : null;
    const origins = coupleY === null
      ? parentPoints.map((p) => ({ x: p.x, y: p.y + NODE_HEIGHT }))
      : [{ x: (parentPoints[0].x + parentPoints[1].x) / 2, y: coupleY }];
    if (parents.some(id => moved?.has(id)) || children.some(id => moved?.has(id))) {
      for (const origin of origins) {
        const y = coupleY ?? origin.y - NODE_HEIGHT / 2;
        for (const child of childPoints)
          segments.push({ x1: origin.x, y1: y, x2: child.x, y2: child.y + NODE_HEIGHT / 2 });
      }
      continue;
    }
    for (const { x, y: startY } of origins) {
      bars.push({
        x, startY, childPoints,
        left: Math.min(x, ...childPoints.map((point) => point.x)),
        right: Math.max(x, ...childPoints.map((point) => point.x)),
        top: Math.max(...parentPoints.map((point) => point.y + NODE_HEIGHT), startY),
        bottom: Math.min(...childPoints.map((point) => point.y)),
      });
    }
  }
  const gaps = new Map<number, typeof bars>();
  for (const bar of bars) {
    const group = gaps.get(bar.bottom) || [];
    group.push(bar);
    gaps.set(bar.bottom, group);
  }
  for (const group of gaps.values()) {
    const lanes: number[] = [];
    const assignments = group.sort((a, b) => a.left - b.left || a.right - b.right || a.x - b.x).map((bar) => {
      let lane = lanes.findIndex((end) => end + 4 < bar.left);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = bar.right;
      return { bar, lane };
    });
    const bottom = group[0].bottom;
    const precedingRows = Object.values(positions).filter((p) => p.y < bottom);
    const top = Math.max(...group.map((bar) => bar.top), ...precedingRows.map((p) => p.y + NODE_HEIGHT));
    for (const { bar, lane } of assignments) {
      const { x, startY, childPoints } = bar;
      const barY = top + (bar.bottom - top) * (lane + 1) / (lanes.length + 1);
      segments.push({ x1: x, y1: startY, x2: x, y2: barY });
      segments.push({
        x1: bar.left,
        y1: barY,
        x2: bar.right,
        y2: barY,
      });
      childPoints.forEach((point) =>
        segments.push({ x1: point.x, y1: barY, x2: point.x, y2: point.y }),
      );
    }
  }
  // A child may be several rows below a parent (for example after adding a
  // deeper branch on the other side). Route long drops around intervening cards.
  const nodes = Object.values(positions).sort((a, b) => a.y - b.y);
  return segments.flatMap((s) => {
    if (s.x1 !== s.x2 || s.y2 - s.y1 <= NODE_HEIGHT) return [s];
    const path: Segment[] = [];
    let y = s.y1;
    for (const point of nodes) {
      if (point.y <= s.y1 || point.y + NODE_HEIGHT >= s.y2 || Math.abs(point.x - s.x1) > NODE_WIDTH / 2) continue;
      const side = point.x + (s.x1 < point.x ? -1 : 1) * (NODE_WIDTH / 2 + 8);
      const above = point.y - 8, below = point.y + NODE_HEIGHT + 8;
      path.push(
        { x1: s.x1, y1: y, x2: s.x1, y2: above },
        { x1: Math.min(s.x1, side), y1: above, x2: Math.max(s.x1, side), y2: above },
        { x1: side, y1: above, x2: side, y2: below },
        { x1: Math.min(s.x1, side), y1: below, x2: Math.max(s.x1, side), y2: below },
      );
      y = below;
    }
    return [...path, { ...s, y1: y }];
  });
}
