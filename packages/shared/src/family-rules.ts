import { familyVariant, createsAncestryCycle, directKind, normalizeName, parentChildEdge, type FamilyLink } from "./index.ts";

/** Resolve an explicit grandparent through a uniquely identified mother or father. */
export function grandparentLinks(links: FamilyLink[]): FamilyLink[] {
  const branchParents = new Map<string, Set<string>>();
  const grandparents: { link: FamilyLink; branch: string; type: string }[] = [];
  for (const link of links) {
    const role = directKind(link.type);
    if (role === "father" || role === "mother") {
      const key = link.toId + "|" + role;
      const matches = branchParents.get(key) || new Set<string>();
      matches.add(link.fromId);
      branchParents.set(key, matches);
    } else {
      const kind = normalizeName(link.type).replace(/[_-]+/g, " ").replace(/^(?:es |su )+/, "");
      const match = /^(abuelo|abuela) (matern|patern)[oa](?: de)?$/.exec(kind);
      if (match) grandparents.push({ link, branch: match[2] === "matern" ? "mother" : "father", type: match[1] === "abuela" ? "madre" : "padre" });
    }
  }
  return grandparents.flatMap(({ link, branch, type }) => {
    const parents = branchParents.get(link.toId + "|" + branch);
    return parents?.size === 1 ? [{ fromId: link.fromId, toId: [...parents][0], type }] : [];
  });
}

/** Validate an addition against recorded facts, independent of how the map is arranged. */
export function familyLinkError(known: FamilyLink[], next: FamilyLink): string | null {
  const previous = grandparentLinks(known);
  const extended = [...known, ...previous];
  const directError = directLinkError(extended, next);
  if (directError) return directError;
  const key = (r: FamilyLink) => JSON.stringify([r.fromId, r.toId, r.type]);
  const checked = new Set(previous.map(key));
  extended.push(next);
  for (const link of grandparentLinks([...known, next])) {
    if (checked.has(key(link))) continue;
    const reason = directLinkError(extended, link);
    if (reason) return reason;
    extended.push(link);
    checked.add(key(link));
  }
  return null;
}

function directLinkError(known: FamilyLink[], next: FamilyLink): string | null {
  const { fromId, toId } = next;
  if (fromId === toId) return "Selecciona dos personas distintas.";
  const kind = directKind(next.type);
  if (!kind) return null;
  const parents = new Map<string, Set<string>>();
  const edge = parentChildEdge(fromId, toId, next.type);
  const lateral = known.filter((r) => ["sibling", "partner"].includes(directKind(r.type) || ""));
  for (const r of known) {
    const existing = parentChildEdge(r.fromId, r.toId, r.type);
    if (!existing) continue;
    const [parent, child] = existing;
    const set = parents.get(child) || new Set<string>();
    set.add(parent);
    parents.set(child, set);
    if (edge && child === edge[1] && (kind === "father" || kind === "mother")) {
      const role = directKind(r.type);
      if ((role === "father" || role === "mother") && (parent === edge[0]) !== (role === kind))
        return "El papel de padre o madre contradice un vínculo registrado. Revisa la ficha del hijo.";
    }
  }
  const ancestor = (a: string, b: string) => createsAncestryCycle(parents, b, a);
  if (edge) {
    const [parent, child] = edge;
    if (ancestor(child, parent)) return "Ese parentesco crearía un ciclo de antepasados.";
    const recorded = parents.get(child) || new Set<string>();
    if (recorded.has(parent) && recorded.size <= 2) return null;
    const updated = new Set([...recorded, parent]);
    for (const r of lateral) {
      if (r.fromId !== child && r.toId !== child) continue;
      const other = r.fromId === child ? r.toId : r.fromId;
      const theirs = parents.get(other);
      if (!theirs) continue;
      const shared = [...updated].some((id) => theirs.has(id));
      if (directKind(r.type) === "partner" && shared)
        return "Ese vínculo atribuiría un padre o una madre en común a dos personas registradas como pareja.";
      if (familyVariant(r.type)==="half" && [...updated].filter(id=>theirs.has(id)).length>1)
        return "Los medios hermanos no pueden compartir dos progenitores.";
      if (directKind(r.type) === "sibling" && updated.size === 2 && theirs.size === 2 && !shared)
        return "Los dos hermanos quedarían con padres distintos. Revisa sus fichas.";
    }
    if ((parents.get(child)?.size || 0) >= 2) return "Esta persona ya tiene dos padres o madres en el árbol.";
    if (lateral.some((r) =>
      (ancestor(r.fromId, parent) && ancestor(child, r.toId)) ||
      (ancestor(r.toId, parent) && ancestor(child, r.fromId))))
      return "El vínculo convertiría a dos hermanos o a una pareja en ascendiente y descendiente.";
  } else {
    if (ancestor(fromId, toId) || ancestor(toId, fromId))
      return "Estas personas ya están vinculadas como ascendiente y descendiente.";
    const opposite = kind === "partner" ? "sibling" : "partner";
    if (lateral.some((r) => directKind(r.type) === opposite &&
      ((r.fromId === fromId && r.toId === toId) || (r.fromId === toId && r.toId === fromId))))
      return "Las fichas ya tienen un vínculo incompatible de pareja o de hermanos.";
    const a = parents.get(fromId), b = parents.get(toId);
    if (kind === "partner" && a && b && [...a].some((id) => b.has(id)))
      return "Estas personas comparten un padre o una madre y figuran como hermanos.";
    if (kind === "sibling") {
      if(familyVariant(next.type)==="half" && a && b && [...a].filter(id=>b.has(id)).length>1)
        return "Los medios hermanos no pueden compartir dos progenitores.";
      if (a && b && (a.size === 2 && b.size === 2) && ![...a].some((id) => b.has(id)))
        return "Los padres registrados son incompatibles con este vínculo de hermanos.";
    }
  }
  return null;
}
