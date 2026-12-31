import {
  normalizeName,
  directKind,
  parentChildEdge,
  relationshipIdentityKey,
  familyLinkError,
  type Person,
  type Library,
  type Relationship,
} from "./index.ts";
export type IdentityMatch = {
  id: string;
  reason: string;
  conflicts?: string[];
};
const plain = (name: string) =>
  normalizeName(name)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const join = (r: Relationship, id: string) =>
  r.fromId === id ? r.toId : r.toId === id ? r.fromId : null;

const variants = [
  ["dani", "daniel", "daniela"],
  ["pepe", "jose"],
  ["paco", "francisco"],
  ["fran", "francisco"],
  ["lola", "dolores"],
  ["manolo", "manuel"],
  ["carmen", "carmela"],
  ["alex", "alejandro", "alejandra"],
];
const firstName = (name: string) => plain(name).split(" ")[0];
const alternatives = new Map<string, Set<string>>();
for (const [short, ...names] of variants) {
  alternatives.set(short, new Set(names));
  for (const name of names) {
    const shorts = alternatives.get(name) ?? new Set<string>();
    shorts.add(short);
    alternatives.set(name, shorts);
  }
}
export function nickname(a: string, b: string) {
  return alternatives.get(firstName(a))?.has(firstName(b)) ?? false;
}

// Only index visible people from this snapshot. Keep the original ranking
// order even when a candidate is both explicit and a nickname match.
export function indexIdentityChoices(people: Person[]) {
  const positions = new Map<string, number>();
  const byName = new Map<string, number[]>();
  people.forEach((person, i) => {
    positions.set(person.id, i);
    const name = firstName(person.name);
    if (!alternatives.has(name)) return;
    const group = byName.get(name) ?? [];
    group.push(i);
    byName.set(name, group);
  });
  return (person: Person) => {
    const matches = new Set<number>();
    for (const id of person.candidateIds) {
      const index = positions.get(id);
      if (index !== undefined) matches.add(index);
    }
    for (const name of alternatives.get(firstName(person.name)) ?? []) {
      for (const index of byName.get(name) ?? []) matches.add(index);
    }
    return [...matches].sort((a, b) => a - b).map((i) => people[i]);
  };
}
export function identityIndex(data: Library) {
  type Context = {
    births: Set<number>;
    deaths: Set<number>;
    places: Set<string>;
    others: Set<string>;
  };
  const contexts = new Map<string, Context>();
  function context(id: string) {
    if (!contexts.has(id))
      contexts.set(id, {
        births: new Set(),
        deaths: new Set(),
        places: new Set(),
        others: new Set(),
      });
    return contexts.get(id)!;
  }
  for (const source of [...data.conversations, ...(data.documents ?? [])]) {
    for (const e of source.events) {
      if (e.certainty === "contradictory") continue;
      for (const id of e.personIds) {
        const x = context(id);
        if (e.place) x.places.add(plain(e.place));
        for (const other of e.personIds) if (other !== id) x.others.add(other);
        // A parent attending a birth does not share the child's birth year.
        if (e.personIds.length !== 1 || !e.year || e.certainty === "inferred")
          continue;
        if (/^(nacimiento|birth|nacio)$/.test(plain(e.type)))
          x.births.add(e.year);
        if (/^(muerte|fallecimiento|death|defuncion)$/.test(plain(e.type)))
          x.deaths.add(e.year);
      }
    }
  }
  const known = data.relationships ?? [];
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const byKey = new Map(known.map((r) => [relationshipIdentityKey(r), r]));
  const intersect = <T>(a: Set<T>, b: Set<T>) => [...a].filter((v) => b.has(v));
  return (person: Person, links: Relationship[], candidates?: Person[]) => {
    const incident = links.filter((r) => join(r, person.id));
    const x = context(person.id),
      name = plain(person.name),
      parts = name.split(" ");
    const aliases = person.aliases.map(plain).filter(Boolean);
    const ranked = [];
    for (const p of candidates ?? data.people) {
      if (p.id === person.id) continue;
      const reasons = new Set<string>(),
        conflicts = new Set<string>();
      const other = plain(p.name),
        tokens = other.split(" ");
      let score = 0;
      function add(points: number, reason: string) {
        if (!reasons.has(reason)) {
          score += points;
          reasons.add(reason);
        }
      }
      if (name === other)
        add(
          42,
          parts.length > 1
            ? "Coincide el nombre completo"
            : "Coincide el nombre de pila",
        );
      else if (parts[0] === tokens[0]) add(10, "Coincide el nombre de pila");
      const variant = nickname(name, other);
      if (variant) add(16, "Posible apodo · " + parts[0] + " / " + tokens[0]);
      const alias =
        p.aliases
          .map(plain)
          .filter(Boolean)
          .find((a) => a === name || aliases.includes(a)) ??
        aliases.find((a) => a === other);
      if (alias) add(32, "Apodo compartido · " + alias);
      const common = parts
        .slice(1)
        .filter(
          (t) =>
            t.length > 2 &&
            !["del", "las", "los"].includes(t) &&
            tokens.slice(1).includes(t),
        );
      if (common.length)
        add(9 * common.length, "Apellidos coincidentes · " + common.join(" "));
      if (person.candidateIds.includes(p.id) && !score)
        add(6, "Posible variante del nombre o del parentesco");
      const y = context(p.id);
      if (x.births.size && y.births.size) {
        if (intersect(x.births, y.births).length)
          add(32, "Edad compatible · mismo año de nacimiento");
        else
          conflicts.add(
            "Años de nacimiento distintos · " +
              [...x.births].join(", ") +
              " y " +
              [...y.births].join(", "),
          );
      }
      if (
        [...x.deaths].some((d) => [...y.births].some((b) => b > d)) ||
        [...y.deaths].some((d) => [...x.births].some((b) => b > d))
      )
        conflicts.add("El fallecimiento figura antes del nacimiento");
      for (const place of intersect(x.places, y.places))
        if (place) add(5, "Lugar compartido · " + place);
      for (const id of intersect(x.others, y.others))
        if (names.has(id)) add(6, "Acontecimientos con " + names.get(id));
      const similar =
        variant || parts[0] === tokens[0] || common.length >= 2 || alias;
      for (const link of incident) {
        const relative = join(link, person.id)!;
        if (relative === p.id) {
          conflicts.add("Hay un parentesco entre las dos fichas");
          continue;
        }
        const proposed = {
          ...link,
          fromId: link.fromId === person.id ? p.id : relative,
          toId: link.toId === person.id ? p.id : relative,
        };
        const existing = byKey.get(relationshipIdentityKey(proposed));
        if (!existing) continue;
        if (!similar && !person.candidateIds.includes(p.id)) continue;
        const edge = parentChildEdge(
          proposed.fromId,
          proposed.toId,
          proposed.type,
        );
        const kind = directKind(link.type);
        if (!names.has(existing.fromId) || !names.has(existing.toId)) continue;
        const description =
          names.get(existing.fromId) +
          " " +
          existing.type +
          " de " +
          names.get(existing.toId);
        add(
          kind === "partner" ? 45 : edge?.[0] === p.id ? 50 : 30,
          description,
        );
      }
      const suggested =
        variant ||
        person.candidateIds.includes(p.id) ||
        alias ||
        name === other ||
        common.length >= 2 ||
        (parts[0] === tokens[0] && score > 10);
      if (!suggested && !candidates) continue;
      const base = known.filter((r) => !join(r, person.id));
      for (const r of incident) {
        const next = {
          ...r,
          fromId: r.fromId === person.id ? p.id : r.fromId,
          toId: r.toId === person.id ? p.id : r.toId,
        };
        const error = familyLinkError(base, next);
        if (error) conflicts.add(error);
        else base.push(next);
      }
      ranked.push({
        id: p.id,
        score,
        reason: [...reasons].join(" · ") || "Selección manual",
        conflicts: [...conflicts],
      });
    }
    return ranked
      .sort(
        (a, b) =>
          a.conflicts.length - b.conflicts.length ||
          b.score - a.score ||
          a.id.localeCompare(b.id),
      )
      .map(({ id, reason, conflicts }): IdentityMatch => ({
        id,
        reason,
        conflicts,
      }));
  };
}
