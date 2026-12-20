import {
  normalizeName,
  directKind, familyVariant,
  type FamilyGraph,
  parentChildEdge,
  type Relationship,
} from "@raices/shared";

/** Labels are relative to the selected user, not to the narrator of an audio. */
export function kinshipLabels(
  referenceId: string | null | undefined,
  relations: Relationship[],
  graph?: FamilyGraph,
): Map<string, string> {
  const labels = new Map<string, Set<string>>();
  if (!referenceId) return new Map();
  if (graph) {
    const pair = (a: string, b: string) => JSON.stringify([a, b].sort());
    const siblings = new Set(graph.siblings.map(([a, b]) => pair(a, b)));
    const partners = new Set(graph.partners.map(([a,b])=>pair(a,b)));
    const previous = new Set((graph.formerPartners??[]).map(([a,b])=>pair(a,b)));
    relations = relations.filter((r) => {
      const edge = parentChildEdge(r.fromId, r.toId, r.type);
      if (edge) return graph.parentsByChild.get(edge[1])?.has(edge[0]);
      const kind = directKind(r.type);
      if (kind === "partner") return (familyVariant(r.type)==="former"?previous:partners).has(pair(r.fromId, r.toId));
      if (kind === "sibling") return siblings.has(pair(r.fromId, r.toId));
      return true;
    });
  }
  const add = (id: string, label: string) => {
    const values = labels.get(id) || new Set<string>();
    if (
      label === "hermano/a" &&
      (values.has("hermano") || values.has("hermana"))
    )
      return;
    if ((label === "hermano" || label === "hermana") && values.has("hermano/a"))
      values.delete("hermano/a");
    if (
      label === "progenitor/a" &&
      (values.has("padre") || values.has("madre"))
    )
      return;
    if ((label === "padre" || label === "madre") && values.has("progenitor/a"))
      values.delete("progenitor/a");
    values.add(label);
    labels.set(id, values);
  };
  add(referenceId, "Tú");
  const normalize = (type: string) =>
    normalizeName(type)
      .replace(/[_-]+/g, " ")
      .replace(/^(es |su )/, "");
  const direct = new Map([
    ["father", "padre"],
    ["mother", "madre"],
    ["son", "hijo"],
    ["daughter", "hija"],
    ["brother", "hermano"],
    ["sister", "hermana"],
    ["conyuge", "cónyuge"],
    ["spouse", "pareja"],
    ["partner", "pareja"],
    ["pareja actual","pareja"],
    ["novio", "pareja"],
    ["novia", "pareja"],
    ["esposo", "pareja"],
    ["esposa", "pareja"],
  ]);
  const genders = new Map<string, Set<"m" | "f">>();
  for (const relation of relations) {
    const type =
      direct.get(normalize(relation.type)) || normalize(relation.type);
    const gender =
      /^(padre|hijo|hermano|abuelo|tio|primo|cunado|suegro)(?:\b|$)/.test(type)
        ? "m"
        : /^(madre|hija|hermana|abuela|tia|prima|cunada|suegra)(?:\b|$)/.test(
              type,
            )
          ? "f"
          : null;
    if (!gender) continue;
    const found = genders.get(relation.fromId) || new Set<"m" | "f">();
    found.add(gender);
    genders.set(relation.fromId, found);
  }
  const gendered = (
    id: string,
    masculine: string,
    feminine: string,
    neutral: string,
  ) => {
    const found = genders.get(id);
    return found?.size === 1
      ? found.has("m")
        ? masculine
        : feminine
      : neutral;
  };
  const supported =
    /^(padre|madre|progenitor|progenitora|hijo|hija|hermano|hermana|pareja|abuelo materno|abuela materna|abuelo paterno|abuela paterna|primo|prima|cunado|cunada|suegro|suegra|tio|tia)$/;
  const accent = (label: string) =>
    (
      ({
        cunado: "cuñado",
        cunada: "cuñada",
        tio: "tío",
        tia: "tía",
      }) as Record<string, string>
    )[label] || label;
  for (const r of relations) {
    const type = direct.get(normalize(r.type)) || normalize(r.type);
    const variant=familyVariant(r.type);
    if(variant && (r.fromId===referenceId||r.toId===referenceId)){
      const other=r.fromId===referenceId?r.toId:r.fromId;
      if(variant==="former")add(other,"expareja");
      else if(variant==="half")add(other,r.toId===referenceId?r.type:"medio hermano/a");
      else add(other,r.toId===referenceId?r.type:variant==="adoptiveParent"?"hijo/a adoptivo/a":"progenitor/a adoptivo/a");
      continue;
    }
    if (type === "cónyuge" && (r.fromId === referenceId || r.toId === referenceId)) {
      add(r.fromId === referenceId ? r.toId : r.fromId, type);
      continue;
    }
    if (r.toId === referenceId && supported.test(type))
      add(r.fromId, accent(type));
    if (r.fromId !== referenceId) continue;
    if (/^(hermano|hermana)$/.test(type))
      add(r.toId, gendered(r.toId, "hermano", "hermana", "hermano/a"));
    else if (type === "pareja") add(r.toId, "pareja");
    else if (/^(padre|madre|progenitor|progenitora)$/.test(type))
      add(r.toId, gendered(r.toId, "hijo", "hija", "hijo/a"));
    else if (/^(hijo|hija)$/.test(type))
      add(r.toId, gendered(r.toId, "padre", "madre", "progenitor/a"));
  }
  // Infer a maternal/paternal grandparent only from explicit parent links.
  for (const parentRelation of relations) {
    const kind =
      direct.get(normalize(parentRelation.type)) ||
      normalize(parentRelation.type);
    if (
      parentRelation.toId !== referenceId ||
      !["madre", "padre"].includes(kind)
    )
      continue;
    for (const grand of relations) {
      const edge = parentChildEdge(grand.fromId, grand.toId, grand.type);
      if (!edge || edge[1] !== parentRelation.fromId || edge[0] === referenceId)
        continue;
      if (labels.has(edge[0])) continue;
      const grandKind =
        direct.get(normalize(grand.type)) || normalize(grand.type);
      const gender =
        grand.fromId === edge[0] && grandKind === "madre"
          ? "abuela"
          : grand.fromId === edge[0] && grandKind === "padre"
            ? "abuelo"
            : "abuelo/a";
      add(
        edge[0],
        `${gender} ${kind === "madre" ? "materno" : "paterno"}${gender === "abuela" ? "a" : ""}`
          .replace("maternoa", "materna")
          .replace("paternoa", "paterna"),
      );
    }
  }
  const parentEdges = relations.flatMap((relation) => {
    const edge = parentChildEdge(relation.fromId, relation.toId, relation.type);
    return edge ? [{ parent: edge[0], child: edge[1], relation }] : [];
  });
  const siblings = relations.filter((relation) =>
    directKind(relation.type)==="sibling",
  );
  const siblingOf = (personId: string) => {
    const parents = new Set(parentEdges.filter((e) => e.child === personId).map((e) => e.parent));
    return new Set([
      ...siblings.filter((r) => r.fromId === personId || r.toId === personId)
        .map((r) => r.fromId === personId ? r.toId : r.fromId),
      ...parentEdges.filter((e) => e.child !== personId && parents.has(e.parent)).map((e) => e.child),
    ]);
  };
  for (const id of siblingOf(referenceId)) {
    const parents=(child:string)=>new Set(parentEdges.filter(e=>e.child===child).map(e=>e.parent));
    const a=parents(id),b=parents(referenceId);
    if(a.size===2&&b.size===2&&[...a].filter(p=>b.has(p)).length===1&&!labels.has(id))
      add(id,gendered(id,"medio hermano","media hermana","medio hermano/a"));
    if (!labels.has(id)) add(id, gendered(id, "hermano", "hermana", "hermano/a"));
  }
  const siblingsOfParents = new Set(
    parentEdges
      .filter((edge) => edge.child === referenceId)
      .flatMap((edge) => [...siblingOf(edge.parent)]),
  );
  for (const relative of siblingsOfParents) {
    if (!labels.has(relative))
      add(relative, gendered(relative, "tío", "tía", "tío/a"));
    for (const edge of parentEdges.filter((item) => item.parent === relative)) {
      if (edge.child !== referenceId && !labels.has(edge.child))
        add(edge.child, gendered(edge.child, "primo", "prima", "primo/a"));
    }
  }
  const partners = relations
    .filter((relation) =>
      /^(pareja|novio|novia|esposo|esposa|conyuge|partner|spouse|husband|wife|marido|mujer)$/.test(
        normalize(relation.type),
      ),
    )
    .flatMap((relation) =>
      relation.fromId === referenceId
        ? [relation.toId]
        : relation.toId === referenceId
          ? [relation.fromId]
          : [],
    );
  const uniquePartners = [...new Set(partners)];
  if (uniquePartners.length === 1) {
    for (const edge of parentEdges.filter(
      (item) => item.child === uniquePartners[0],
    )) {
      if (!labels.has(edge.parent))
        add(edge.parent, gendered(edge.parent, "suegro", "suegra", "suegro/a"));
      for (const grand of parentEdges.filter(
        (item) => item.child === edge.parent,
      )) {
        if (grand.parent !== referenceId && !labels.has(grand.parent))
          add(
            grand.parent,
            gendered(
              grand.parent,
              "abuelo político",
              "abuela política",
              "abuelo/a político/a",
            ),
          );
      }
    }
    for (const relative of siblingOf(uniquePartners[0])) {
      if (relative !== referenceId && !labels.has(relative))
        add(relative, gendered(relative, "cuñado", "cuñada", "cuñado/a"));
    }
  }
  return new Map(
    [...labels]
      .filter(([, values]) => values.size === 1)
      .map(([id, values]) => [id, [...values][0]]),
  );
}
