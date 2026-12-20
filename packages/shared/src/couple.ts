import {
  directKind,
  familyVariant,
  normalizeName,
  parentChildEdge,
  type FamilyLink,
} from "./index.ts";

export const coupleTypes = [
  "pareja",
  "cónyuge",
  "separación",
  "divorcio",
] as const;
export type CoupleType = (typeof coupleTypes)[number] | "expareja";
export const coupleKey = (a: string, b: string) => [a, b].sort().join("|");

export function coupleType(type: string): CoupleType | null {
  if (directKind(type) !== "partner") return null;
  const role = normalizeName(type)
    .replace(/[_-]+/g, " ")
    .replace(/^(?:es |su )+/, "");
  if (familyVariant(type) === "former") {
    if (/^divor/.test(role)) return "divorcio";
    if (/^separ/.test(role)) return "separación";
    return "expareja";
  }
  return /^(pareja|novio|novia|partner)\b/.test(role) ? "pareja" : "cónyuge";
}

// Only recorded filiation is sufficient to offer a new relationship.
export function personCouples(personId: string, links: FamilyLink[]) {
  const result = new Map<
    string,
    { status: CoupleType | null; children: Set<string> }
  >();
  function entry(other: string) {
    if (!result.has(other))
      result.set(other, { status: null, children: new Set() });
    return result.get(other)!;
  }
  const parents = new Map<string, Set<string>>();
  for (const { fromId, toId, type } of links) {
    const edge = parentChildEdge(fromId, toId, type);
    if (edge) {
      const [parent, child] = edge;
      if (!parents.has(child)) parents.set(child, new Set());
      parents.get(child)!.add(parent);
    } else if (fromId !== toId && (fromId === personId || toId === personId)) {
      const status = coupleType(type);
      if (status) entry(fromId === personId ? toId : fromId).status = status;
    }
  }
  for (const [child, ids] of parents)
    if (ids.has(personId)) {
      for (const id of ids) if (id !== personId) entry(id).children.add(child);
    }
  return result;
}
