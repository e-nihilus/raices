import {
  normalizeName,
  parentChildEdge,
  type Person,
  type Relationship,
} from "@raices/shared";

/** Proposals are presentation-only: never change names, aliases or audio evidence. */
export function inferFamilySurnames(
  people: Person[],
  relationships: Relationship[],
): Map<string, string> {
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const proposals = new Map<string, Map<string, string>>();
  const nameParts = (name: string) => {
    const parts = name.trim().split(/\s+/);
    if (
      parts.some(
        (part) => !/^[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*$/u.test(part),
      )
    )
      return [];
    return parts;
  };
  const particle = (part: string) =>
    /^(de|del|la|las|los|y|san|santa)$/i.test(part);
  const surnamesOf = (name: string) => {
    const parts = nameParts(name);
    if (
      parts.length < 3 ||
      parts.slice(-2).some(particle) ||
      particle(parts[parts.length - 3])
    )
      return [];
    return parts.slice(-2);
  };
  const conflicts = new Set<string>();
  const add = (targetId: string, surnames: string[]) => {
    const target = peopleById.get(targetId);
    if (!target) return;
    const parts = nameParts(target.name);
    if (!parts.length || parts.length > 2 || parts.some(particle)) return;
    if (parts.length === 2) {
      if (surnames.length !== 2) return;
      if (normalizeName(parts[1]) !== normalizeName(surnames[0])) {
        conflicts.add(targetId);
        return;
      }
    }
    const fullName = [
      target.name.trim(),
      ...surnames.slice(parts.length - 1),
    ].join(" ");
    const options = proposals.get(targetId) || new Map<string, string>();
    options.set(normalizeName(fullName), fullName);
    proposals.set(targetId, options);
  };
  const addSibling = (targetId: string, sourceId: string) => {
    const source = peopleById.get(sourceId);
    const surnames = source ? surnamesOf(source.name) : [];
    if (surnames.length === 2) add(targetId, surnames);
  };
  const parentsByChild = new Map<string, Set<string>>();
  const siblings: Relationship[] = [];
  const roles = new Map<string, string>();
  const half = new Set<string>();
  const pair = (a: string, b: string) => JSON.stringify([a, b].sort());
  for (const relation of relationships) {
    if (
      !peopleById.has(relation.fromId) ||
      !peopleById.has(relation.toId) ||
      relation.fromId === relation.toId
    )
      continue;
    const kind = normalizeName(relation.type)
      .replace(/[_-]+/g, " ")
      .replace(/^(es |su )/, "");
    if (
      /^(medio hermano|media hermana|half sibling|half brother|half sister)$/.test(
        kind,
      )
    )
      half.add(pair(relation.fromId, relation.toId));
    if (/^(hermano|hermana|brother|sister|sibling)$/.test(kind)) {
      siblings.push(relation);
    }
    const edge = parentChildEdge(relation.fromId, relation.toId, relation.type);
    if (!edge) continue;
    const [parent, child] = edge;
    const parents = parentsByChild.get(child) || new Set<string>();
    parents.add(parent);
    parentsByChild.set(child, parents);
    // The relationship must explicitly identify which parent is meant.
    if (
      relation.fromId !== parent ||
      !/^(padre|madre|father|mother)$/.test(kind)
    )
      continue;
    roles.set(
      JSON.stringify([child, parent]),
      /^(padre|father)$/.test(kind) ? "father" : "mother",
    );
    const surnames = surnamesOf(peopleById.get(child)!.name);
    if (surnames.length !== 2) continue;
    add(parent, [surnames[/^(padre|father)$/.test(kind) ? 0 : 1]]);
  }
  // Only use recorded surnames. A known first surname can also establish the order.
  for (const [child, parents] of parentsByChild) {
    if (parents.size !== 2) continue;
    const ids = [...parents];
    const names = ids.map((id) => {
      const name = peopleById.get(id)!.name;
      const parts = nameParts(name);
      return parts.length === 2 && !parts.some(particle)
        ? parts[1]
        : surnamesOf(name)[0];
    });
    if (!names[0] || !names[1]) continue;
    const parts = nameParts(peopleById.get(child)!.name);
    if (parts.length === 2) {
      if (normalizeName(parts[1]) === normalizeName(names[1])) names.reverse();
      add(child, names);
    } else if (parts.length === 1) {
      const [a, b] = ids.map((id) => roles.get(JSON.stringify([child, id])));
      if (a === "father" && b === "mother") add(child, names);
      if (b === "father" && a === "mother") add(child, names.reverse());
    }
  }
  for (const { fromId, toId } of siblings) {
    if (half.has(pair(fromId, toId))) continue;
    const a = parentsByChild.get(fromId),
      b = parentsByChild.get(toId);
    if (a && b) {
      const shared = [...a].filter((id) => b.has(id));
      if (
        shared.length === 1 ||
        ((a.size >= 2 || b.size >= 2) && !shared.length)
      )
        continue;
    }
    addSibling(fromId, toId);
    addSibling(toId, fromId);
  }
  // Two explicitly recorded shared parents provide another way to identify siblings.
  const families = new Map<string, string[]>();
  for (const [child, parents] of parentsByChild) {
    if (parents.size !== 2) continue;
    const group = JSON.stringify([...parents].sort());
    const previous = families.get(group) ?? [];
    for (const sibling of previous) {
      if (half.has(pair(child, sibling))) continue;
      addSibling(child, sibling);
      addSibling(sibling, child);
    }
    previous.push(child);
    families.set(group, previous);
  }
  return new Map(
    [...proposals]
      .filter(([id, names]) => !conflicts.has(id) && names.size === 1)
      .map(([id, names]) => [id, [...names.values()][0]]),
  );
}
