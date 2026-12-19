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
  const particle = (part: string) => /^(de|del|la|las|los|y|san|santa)$/i.test(part);
  const surnamesOf = (name: string) => {
    const parts = nameParts(name);
    if (parts.length < 3 || parts.slice(-2).some(particle) || particle(parts[parts.length - 3])) return [];
    return parts.slice(-2);
  };
  const add = (targetId: string, surnames: string[]) => {
    const target = peopleById.get(targetId);
    if (!target || nameParts(target.name).length !== 1 || particle(target.name.trim())) return;
    const fullName = `${target.name.trim()} ${surnames.join(" ")}`;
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
    const surnames = surnamesOf(peopleById.get(child)!.name);
    if (surnames.length !== 2) continue;
    add(parent, [surnames[/^(padre|father)$/.test(kind) ? 0 : 1]]);
  }
  for (const { fromId, toId } of siblings) {
    const a = parentsByChild.get(fromId), b = parentsByChild.get(toId);
    if (a && b) {
      const shared = [...a].filter((id) => b.has(id));
      if (shared.length === 1 || ((a.size >= 2 || b.size >= 2) && !shared.length)) continue;
    }
    addSibling(fromId, toId);
    addSibling(toId, fromId);
  }
  // Two explicitly recorded shared parents provide another way to identify siblings.
  const children = [...parentsByChild.entries()].filter(
    ([, parents]) => parents.size === 2,
  );
  for (let i = 0; i < children.length; i++)
    for (let j = i + 1; j < children.length; j++) {
      const [a, parentsA] = children[i],
        [b, parentsB] = children[j];
      if ([...parentsA].every((id) => parentsB.has(id))) {
        addSibling(a, b);
        addSibling(b, a);
      }
    }
  return new Map(
    [...proposals]
      .filter(([, names]) => names.size === 1)
      .map(([id, names]) => [id, [...names.values()][0]]),
  );
}
