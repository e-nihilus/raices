import { coupleType, familyVariant, createsAncestryCycle, directKind, familyLinkError, normalizeName, type Person, type Relationship } from "./index.ts";

import { grandparentLinks } from "./family-rules.ts";

export type FamilyGraph = {
  parentsByChild: Map<string, Set<string>>;
  partners: [string, string][];
  marriages?: Set<string>;
  formerPartners?: [string,string][];
  halfSiblings?: [string,string][];
  siblings: [string, string][];
  inferredSiblingParents: boolean;
  childrenWithInferredParents?: string[];
  inconsistentPeople: string[];
};

export function familyGraph(
  people: Person[],
  relationships: Relationship[],
): FamilyGraph {
  const ids = new Set(people.map((person) => person.id));
  const parentsByChild = new Map<string, Set<string>>();
  const partners = new Map<string, [string, string]>();
  const marriages = new Set<string>();
  const former = new Set<string>();
  const half = new Set<string>();
  const siblings: [string, string][] = [];
  const mothersByChild = new Map<string, Set<string>>();
  const fathersByChild = new Map<string, Set<string>>();
  for (const relation of relationships) {
    if (
      !ids.has(relation.fromId) ||
      !ids.has(relation.toId) ||
      relation.fromId === relation.toId
    )
      continue;
    const direct = directKind(relation.type);
    let parent: string | undefined;
    let child: string | undefined;
    if (direct === "father" || direct === "mother" || direct === "parent") {
      [parent, child] = [relation.fromId, relation.toId];
      const roles = direct === "mother" ? mothersByChild : direct === "father" ? fathersByChild : null;
      if (roles) {
        const recorded = roles.get(child) || new Set<string>();
        recorded.add(parent);
        roles.set(child, recorded);
      }
    } else if (direct === "child") {
      [parent, child] = [relation.toId, relation.fromId];
    } else if (direct === "partner") {
      const pair = [relation.fromId, relation.toId].sort() as [string, string];
      if(familyVariant(relation.type)==="former")former.add(pair.join("|"));
      if(coupleType(relation.type)==="cónyuge")marriages.add(pair.join("|"));
      partners.set(pair.join("|"), pair);
    } else if (direct === "sibling") {
      if(familyVariant(relation.type)==="half")half.add([relation.fromId,relation.toId].sort().join("|"));
      siblings.push([relation.fromId, relation.toId]);

    }
    if (parent && child) {
      const parents = parentsByChild.get(child) || new Set<string>();
      parents.add(parent);
      parentsByChild.set(child, parents);
    }
  }
  const inconsistent = new Set<string>();
  const ambiguous = new Set<string>();
  for (const [child, parents] of parentsByChild) {
    const mothers = mothersByChild.get(child);
    const fathers = fathersByChild.get(child);
    if (parents.size > 2 || (mothers?.size || 0) > 1 || (fathers?.size || 0) > 1 ||
        [...(mothers || [])].some((id) => fathers?.has(id))) {
      ambiguous.add(child);
      inconsistent.add(child);
      parentsByChild.delete(child);
    }
  }
  // Evaluate proposed grandparent links together. Their input order must never
  // decide which of two incompatible candidates gets the remaining place.
  const visible = relationships.filter((r) => ids.has(r.fromId) && ids.has(r.toId) && r.fromId !== r.toId);
  const resolved = grandparentLinks(visible.filter((r) => !ambiguous.has(r.toId)));
  for (const link of resolved) {
    if (ambiguous.has(link.toId)) continue;
    if (familyLinkError(visible, link)) {
      inconsistent.add(link.toId);
      continue;
    }
    const parents = parentsByChild.get(link.toId) || new Set<string>();
    if (new Set([...parents, ...resolved.filter((r) => r.toId === link.toId).map((r) => r.fromId)]).size > 2) {
      inconsistent.add(link.toId);
      continue;
    }
    parents.add(link.fromId);
    parentsByChild.set(link.toId, parents);
  }
  // Half-siblings on opposite sides are not siblings of each other. Consult
  // only direct neighbors with known parents; never reuse an inferred set.
  const inferred = new Set<string>();
  const adopted=new Set(visible.flatMap(r=>familyVariant(r.type)==="adoptiveParent"?[r.toId]:familyVariant(r.type)==="adoptedChild"?[r.fromId]:[]));
  const recordedParents = new Map(parentsByChild);
  const adjacent = new Map<string, Set<string>>();
  const validSiblings: [string, string][] = [];
  for (const [a, b] of siblings) {
    const partial=half.has([a,b].sort().join("|"));
    if (familyLinkError(visible, { fromId: a, toId: b, type: partial?"medio hermano":"hermano" })) {
      inconsistent.add(a);
      inconsistent.add(b);
      continue;
    }
    validSiblings.push([a, b]);
    if(partial||adopted.has(a)||adopted.has(b))continue;
    for (const [member, other] of [[a, b], [b, a]]) {
      const neighbors = adjacent.get(member) || new Set<string>();
      neighbors.add(other);
      adjacent.set(member, neighbors);
    }
  }
  for (const [member, neighbors] of adjacent) {
    if (recordedParents.has(member) || ambiguous.has(member)) continue;
    const sets = [...neighbors].map((id) => recordedParents.get(id)).filter((s): s is Set<string> => !!s);
    if (!sets.length) continue;
    const common = [...sets[0]];
    if (sets.some((set) => set.size !== common.length || common.some((id) => !set.has(id)))) continue;
    if (!common.length || common.some((id) => familyLinkError(visible, { fromId: id, toId: member, type: "progenitor" }))) continue;
    parentsByChild.set(member, new Set(common));
    inferred.add(member);
  }
  // Hide every edge participating in an ancestry cycle; keep the underlying
  // records intact so the user can review their evidence.
  const cyclic: [string, string][] = [];
  for (const [child, parents] of parentsByChild) for (const parent of parents) {
    if (createsAncestryCycle(parentsByChild, parent, child)) cyclic.push([parent, child]);
  }
  for (const [parent, child] of cyclic) {
    inconsistent.add(parent);
    inconsistent.add(child);
    parentsByChild.get(child)!.delete(parent);
    if (!parentsByChild.get(child)!.size) parentsByChild.delete(child);
  }
  for (const [key, [a, b]] of partners) {
    if (familyLinkError(visible, { fromId: a, toId: b, type: "pareja" }) || createsAncestryCycle(parentsByChild, a, b) || createsAncestryCycle(parentsByChild, b, a)) {
      inconsistent.add(a);
      inconsistent.add(b);
      partners.delete(key);
    }
  }
  for (const parents of parentsByChild.values()) {
    const [a, b] = [...parents];
    if (parents.size === 2 && (createsAncestryCycle(parentsByChild, a, b) || createsAncestryCycle(parentsByChild, b, a))) {
      inconsistent.add(a);
      inconsistent.add(b);
    }
  }
  const childrenWithInferredParents = [...inferred].filter(id => parentsByChild.has(id));
  return {
    parentsByChild,
    marriages,
    partners: [...partners.values()].filter(pair=>!former.has(pair.join("|"))),
    formerPartners:[...partners.values()].filter(pair=>former.has(pair.join("|"))),
    halfSiblings:validSiblings.filter(pair=>half.has([...pair].sort().join("|"))),
    siblings: validSiblings,
    inferredSiblingParents: childrenWithInferredParents.length > 0,
    childrenWithInferredParents,
    inconsistentPeople: [...inconsistent],
  };
}

/** Options for a direct manual relative, using the same parent graph as the map. */
export function manualRelativeRestrictions(people: Person[], relationships: Relationship[], anchorId: string): Partial<Record<"padre" | "madre" | "progenitor" | "hermano" | "hermana", string>> {
  const graph = familyGraph(people, relationships);
  const parents = graph.parentsByChild.get(anchorId) || new Set<string>();
  const restrictions: Partial<Record<"padre" | "madre" | "progenitor" | "hermano" | "hermana", string>> = {};
  if (!parents.size) {
    restrictions.hermano = restrictions.hermana = "Añade al menos un padre o una madre antes de añadir hermanos.";
  }
  if (parents.size >= 2) {
    restrictions.padre = restrictions.madre = restrictions.progenitor = "Esta persona ya tiene dos padres o madres en el árbol.";
    return restrictions;
  }
  for (const relation of relationships) {
    if (relation.toId !== anchorId || !parents.has(relation.fromId)) continue;
    const type = normalizeName(relation.type).replace(/[_-]+/g, " ").replace(/^(es |su )/, "");
    if (/^(padre|father)(?:\b|$)/.test(type)) restrictions.padre = "Esta persona ya tiene un padre en el árbol.";
    if (/^(madre|mother)(?:\b|$)/.test(type)) restrictions.madre = "Esta persona ya tiene una madre en el árbol.";
  }
  if (parents.size === 1 && !restrictions.padre && !restrictions.madre) {
    restrictions.padre = restrictions.madre = "Ya hay un padre o una madre registrado, pero no se ha indicado cuál.";
  }
  return restrictions;
}
