import {
  directKind,
  familyVariant,
  normalizeName,
  parentChildEdge,
  type FamilyGraph,
  type FamilyLink,
  type PersonGender,
} from "@raices/shared";

const roles = {
  parent: ["padre", "madre", "progenitor/a"],
  child: ["hijo", "hija", "hijo/a"],
  sibling: ["hermano", "hermana", "hermano/a"],
  half: ["medio hermano", "media hermana", "medio hermano/a"],
  grandparent: ["abuelo", "abuela", "abuelo/a"],
  grandchild: ["nieto", "nieta", "nieto/a"],
  greatGrandparent: ["bisabuelo", "bisabuela", "bisabuelo/a"],
  greatGrandchild: ["bisnieto", "bisnieta", "bisnieto/a"],
  greatGreatGrandparent: ["tatarabuelo", "tatarabuela", "tatarabuelo/a"],
  greatGreatGrandchild: ["tataranieto", "tataranieta", "tataranieto/a"],
  uncle: ["tío", "tía", "tío/a"],
  nephew: ["sobrino", "sobrina", "sobrino/a"],
  greatUncle: ["tío abuelo", "tía abuela", "tío/a abuelo/a"],
  greatNephew: ["sobrino nieto", "sobrina nieta", "sobrino/a nieto/a"],
  cousin: ["primo", "prima", "primo/a"],
  parentInLaw: ["suegro", "suegra", "suegro/a"],
  childInLaw: ["yerno", "nuera", "yerno/nuera"],
  siblingInLaw: ["cuñado", "cuñada", "cuñado/a"],
  grandparentInLaw: [
    "abuelo político",
    "abuela política",
    "abuelo/a político/a",
  ],
  grandchildInLaw: ["nieto político", "nieta política", "nieto/a político/a"],
  adoptiveParent: [
    "padre adoptivo",
    "madre adoptiva",
    "progenitor/a adoptivo/a",
  ],
  adoptedChild: ["hijo adoptivo", "hija adoptiva", "hijo/a adoptivo/a"],
} as const;
type Role = keyof typeof roles;

// Each route has a reciprocal meaning. Only these paths are admissible:
// U = parent, D = child, S = sibling, P = unambiguous current partner.
const routes: [string, Role, Role][] = [
  ["U", "parent", "child"],
  ["UU", "grandparent", "grandchild"],
  ["UUU", "greatGrandparent", "greatGrandchild"],
  ["UUUU", "greatGreatGrandparent", "greatGreatGrandchild"],
  ["S", "sibling", "sibling"],
  ["US", "uncle", "nephew"],
  ["USP", "uncle", "nephew"],
  ["UUS", "greatUncle", "greatNephew"],
  ["USD", "cousin", "cousin"],
  ["PU", "parentInLaw", "childInLaw"],
  ["PS", "siblingInLaw", "siblingInLaw"],
  ["PUU", "grandparentInLaw", "grandchildInLaw"],
];
const reverse = (path: string) =>
  [...path]
    .reverse()
    .map((c) => (c === "U" ? "D" : c === "D" ? "U" : c))
    .join("");
const paths = new Map<string, Role>();
const inverse = new Map<Role, Role>();
for (const [path, role, back] of routes) {
  paths.set(path, role);
  paths.set(reverse(path), back);
  inverse.set(role, back);
  inverse.set(back, role);
}

const normalize = (type: string) =>
  normalizeName(type)
    .replace(/[_-]+/g, " ")
    .replace(/^(?:es |su )+/, "")
    .replace(/ (de|of)$/, "");
const explicit = new Map<string, Role>();
for (const key of inverse.keys()) {
  for (const label of roles[key]) explicit.set(normalize(label), key);
}
type Index = Map<string, Set<string>>;
function connect(index: Index, a: string, b: string) {
  const values = index.get(a) ?? new Set<string>();
  values.add(b);
  index.set(a, values);
}
function connectBoth(index: Index, a: string, b: string) {
  connect(index, a, b);
  connect(index, b, a);
}
const pair = (a: string, b: string) => JSON.stringify([a, b].sort());

function indexFamily(relations: FamilyLink[], graph?: FamilyGraph) {
  const parents: Index = graph?.parentsByChild ?? new Map();
  const children: Index = new Map(),
    siblings: Index = new Map(),
    partners: Index = new Map();
  const half = new Set<string>(),
    adopted = new Set<string>(),
    former = new Set<string>();
  const spouses = new Set<string>();
  const gender: Index = new Map();
  const otherLinks: FamilyLink[] = [];
  for (const [a, b] of graph?.siblings ?? []) connectBoth(siblings, a, b);
  for (const [a, b] of graph?.partners ?? []) connectBoth(partners, a, b);
  for (const [a, b] of graph?.formerPartners ?? []) former.add(pair(a, b));
  for (const [a, b] of graph?.halfSiblings ?? []) half.add(pair(a, b));

  // Role evidence belongs to the source of a recorded link, never its target.
  for (const link of relations) {
    const { fromId: a, toId: b, type } = link;
    if (a === b) continue;
    const edge = parentChildEdge(a, b, type),
      kind = directKind(type),
      variant = familyVariant(type);
    const normalized = normalize(type);
    if (edge) {
      if (!graph) connect(parents, edge[1], edge[0]);
      if (!parents.get(edge[1])?.has(edge[0])) continue;
      if (variant === "adoptiveParent" || variant === "adoptedChild")
        adopted.add(pair(a, b));
    } else if (kind === "sibling") {
      if (!graph) connectBoth(siblings, a, b);
      if (!siblings.get(a)?.has(b)) continue;
      if (variant === "half") half.add(pair(a, b));
    } else if (kind === "partner") {
      if (!graph) {
        if (variant === "former") former.add(pair(a, b));
        else connectBoth(partners, a, b);
      }
      if (variant === "former" || !partners.get(a)?.has(b)) continue;
      if (normalized === "conyuge") spouses.add(pair(a, b));
    } else otherLinks.push(link);
    const role = normalized.replace(
      /^(medio |media |half |adoptive |adopted )/,
      "",
    );
    if (
      /^(padre|hijo|hermano|abuelo|bisabuelo|tatarabuelo|nieto|bisnieto|tataranieto|tio|primo|cunado|suegro|sobrino|yerno|novio|esposo|marido|father|son|brother|husband)( |$)/.test(
        role,
      )
    )
      connect(gender, a, "m");
    if (
      /^(madre|hija|hermana|abuela|bisabuela|tatarabuela|nieta|bisnieta|tataranieta|tia|prima|cunada|suegra|sobrina|nuera|novia|esposa|mujer|mother|daughter|sister|wife)( |$)/.test(
        role,
      )
    )
      connect(gender, a, "f");
  }
  for (const [child, ids] of parents)
    for (const parent of ids) connect(children, parent, child);
  return {
    parents,
    children,
    siblings,
    partners,
    half,
    adopted,
    former,
    spouses,
    gender,
    otherLinks,
  };
}

function suggestion(evidence?: Set<string>): "female" | "male" | undefined {
  if (evidence?.size !== 1) return undefined;
  return evidence.has("f") ? "female" : "male";
}

export function inferredGender(
  id: string,
  links: FamilyLink[],
  graph: FamilyGraph,
) {
  return suggestion(indexFamily(links, graph).gender.get(id));
}

export function kinshipLabels(
  reference: string | null | undefined,
  relations: FamilyLink[],
  graph?: FamilyGraph,
  overrides?: Record<string, PersonGender>,
): Map<string, string> {
  const labels = new Map<string, string>();
  if (!reference) return labels;
  const referenceId = reference;
  const {
    parents,
    children,
    siblings,
    partners,
    half,
    adopted,
    former,
    spouses,
    gender,
    otherLinks,
  } = indexFamily(relations, graph);
  const word = (id: string, role: Role) => {
    const value = overrides?.[id] ?? suggestion(gender.get(id));
    return roles[role][value === "male" ? 0 : value === "female" ? 1 : 2];
  };
  function grandparent(id: string, maternal: boolean) {
    const label = word(id, "grandparent");
    if (label === "abuelo/a") return label;
    return (
      label +
      " " +
      (maternal ? "matern" : "patern") +
      (label === "abuela" ? "a" : "o")
    );
  }
  const siblingCache: Index = new Map();
  function siblingsOf(id: string) {
    const cached = siblingCache.get(id);
    if (cached) return cached;
    const result = new Set(siblings.get(id));
    for (const parent of parents.get(id) ?? [])
      for (const child of children.get(parent) ?? [])
        if (child !== id) result.add(child);
    siblingCache.set(id, result);
    return result;
  }
  function neighbors(id: string, step: string) {
    if (step === "U") return parents.get(id);
    if (step === "D") return children.get(id);
    if (step === "S") return siblingsOf(id);
    const current = partners.get(id);
    if (current?.size !== 1) return;
    const [other] = current;
    if (partners.get(other)?.size === 1 && !former.has(pair(id, other)))
      return current;
  }
  // Prefer specific direct facts. Conflicting paths of equal priority must
  // not depend on insertion order.
  const candidates = new Map<string, { rank: number; values: Set<string> }>();
  function offer(id: string, value: string, rank: number) {
    if (id === referenceId) return;
    const old = candidates.get(id);
    if (!old || rank < old.rank)
      candidates.set(id, { rank, values: new Set([value]) });
    else if (rank === old.rank) old.values.add(value);
  }
  for (const id of partners.get(referenceId) ?? []) {
    const key = pair(referenceId, id);
    if (!former.has(key)) offer(id, spouses.has(key) ? "cónyuge" : "pareja", 0);
  }
  for (const { fromId: a, toId: b } of relations) {
    if ((a === referenceId || b === referenceId) && former.has(pair(a, b)))
      offer(a === referenceId ? b : a, "expareja", 0);
  }
  for (const { fromId: a, toId: b, type } of otherLinks) {
    const raw = normalize(type);
    const base = raw.replace(/ (materno|materna|paterno|paterna)$/, "");
    const role = explicit.get(base);
    if (!role) continue;
    // A recorded uncle/nephew link may have no intervening parent in the tree.
    if (role === "uncle" || role === "nephew") {
      const [uncle, nephew] = role === "uncle" ? [a, b] : [b, a];
      for (const partner of neighbors(uncle, "P") ?? []) {
        if (nephew === referenceId) offer(partner, word(partner, "uncle"), 13);
        if (partner === referenceId) offer(nephew, word(nephew, "nephew"), 13);
      }
    }
    if (a !== referenceId && b !== referenceId) continue;
    if (b === referenceId)
      offer(
        a,
        raw !== base && role === "grandparent"
          ? grandparent(a, raw.includes(" matern"))
          : word(a, role),
        0,
      );
    else offer(b, word(b, inverse.get(role)!), 0);
  }

  for (const [path, role] of paths) {
    function visit(id: string, depth: number, seen: Set<string>) {
      if (depth < path.length) {
        for (const next of neighbors(id, path[depth]) ?? []) {
          if (seen.has(next)) continue;
          seen.add(next);
          visit(next, depth + 1, seen);
          seen.delete(next);
        }
        return;
      }
      let label: string = word(id, role);
      if (path === "S") {
        const a = parents.get(referenceId),
          b = parents.get(id);
        if (
          half.has(pair(id, referenceId)) ||
          (a?.size === 2 &&
            b?.size === 2 &&
            [...a].filter((p) => b.has(p)).length === 1)
        )
          label = word(id, "half");
      }
      if ((path === "U" || path === "D") && adopted.has(pair(id, referenceId)))
        label = word(id, path === "U" ? "adoptiveParent" : "adoptedChild");
      if (path === "UU") {
        const [, via] = seen;
        const parent = word(via, "parent");
        if (parent !== "progenitor/a")
          label = grandparent(id, parent === "madre");
      }
      offer(id, label, path.includes("P") ? 10 + path.length : path.length);
    }
    visit(referenceId, 0, new Set([referenceId]));
  }
  // Describe shared descendants without assuming a couple. Combine
  // multiple children before choosing the wording for either direction.
  const otherParents: Index = new Map(),
    otherGrandparents: Index = new Map();
  for (const child of children.get(referenceId) ?? []) {
    for (const other of parents.get(child) ?? []) {
      if (other === referenceId) continue;
      offer(other, "Hijos en común", 20);
      for (const grand of parents.get(other) ?? [])
        connect(otherGrandparents, grand, child);
    }
    for (const grandchild of children.get(child) ?? [])
      for (const other of parents.get(grandchild) ?? [])
        if (other !== child) connect(otherParents, other, grandchild);
  }
  for (const [id, ids] of otherParents) {
    const who =
      ids.size > 1 ? "sus nietos" : "su " + word([...ids][0], "grandchild");
    offer(id, word(id, "parent") + " de " + who, 21);
  }
  for (const [id, ids] of otherGrandparents) {
    const who = ids.size > 1 ? "sus hijos" : "su " + word([...ids][0], "child");
    offer(id, word(id, "grandparent") + " de " + who, 21);
  }
  labels.set(referenceId, "Tú");
  for (const [id, { values }] of candidates)
    if (values.size === 1) labels.set(id, [...values][0]);
  return labels;
}

// Recognise complete kinship queries without treating "mi casa" as a relative.
export function requestedKinship(term: string) {
  const role = term.replace(/^mi /, "");
  const base = role.replace(/ (materna|paterna|materno|paterno)$/, "");
  if (explicit.has(base) || ["pareja", "conyuge", "expareja"].includes(role))
    return role;
}
