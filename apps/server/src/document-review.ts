import {
  nickname, directionIssue, directKind, explicitVariant,familyVariant,
  familyLinkError,
  normalizeName,
  parentChildEdge,
  relationshipIdentityKey,
  type Extraction,
  type FamilyLink,
  type Person,
  type Relationship,
} from "@raices/shared";
import { matchPersonName } from "./person-identity.ts";

const plain = (value: string) =>
  normalizeName(value)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const mentions = (text: string, name: string) =>
  !!plain(name) && (" " + plain(text) + " ").includes(" " + plain(name) + " ");

const terms = {
  father: /\b(padres?|papa|father)\b/,
  mother: /\b(madres?|mama|mother)\b/,
  parent: /\b(padres?|madres?|progenitor(?:es|a)?|parents?)\b/,
  child: /\b(hij[oa]s?|son|daughter|child|children)\b/,
  partner:
    /\b(pareja|novi[oa]s?|conyuges?|espos[oa]s?|marido|mujer|casad[oa]s?|matrimonio|contrajeron|partner|spouse|wife|husband)\b/,
  sibling: /\b(herman[oa]s?|brother|sister|siblings?)\b/,
};

function supportedByQuote(type: string, quote: string) {
  const kind = directKind(type);
  if (!explicitVariant(type,quote))return false;
  if(familyVariant(type)==="former")return true;
  if (kind) return terms[kind].test(plain(quote));
  const role = plain(type).replace(/ de$/, "");
  return mentions(quote, role);
}

// Never let a name supplied only by the tree become evidence from the file.
export function documentEvidence(raw: Extraction, text: string): Extraction {
  const people = new Map(
    raw.people.filter((p) => mentions(text, p.name)).map((p) => [p.key, p]),
  );
  const claims = raw.claims.filter(
    (c) => c.quote.trim() && text.includes(c.quote),
  );
  const quotes = new Map(claims.map((c) => [c.key, c.quote]));
  const cited = (key: string, quote: string) => {
    const person = people.get(key);
    return !!person && mentions(quote, person.name);
  };
  const unsupported = new Set<string>();
  const relationships = raw.relationships.filter((r) => {
    const quote = quotes.get(r.claimKey) || "";
    const supported =
      r.fromKey !== r.toKey &&
      quote.split(/[|\t]/u).some(cell =>
        cited(r.fromKey, cell) && cited(r.toKey, cell) &&
        supportedByQuote(r.type, cell) &&
        !directionIssue(cell,people.get(r.fromKey)!.name,people.get(r.toKey)!.name,r.type)
      );
    if (!supported) unsupported.add(r.claimKey);
    return supported;
  });
  const events = raw.events.flatMap((e) => {
    const claimKeys = e.claimKeys.filter((key) => quotes.has(key));
    if (!claimKeys.length) return [];
    const personKeys = e.personKeys.filter((id) =>
      claimKeys.some((key) => cited(id, quotes.get(key)!)),
    );
    return [
      {
        ...e,
        personKeys,
        claimKeys,
        certainty:
          e.certainty === "confirmed" ? ("pending" as const) : e.certainty,
      },
    ];
  });
  const reviewed = claims.map((c) => ({
    ...c,
    certainty: unsupported.has(c.key)
      ? ("contradictory" as const)
      : c.certainty === "confirmed"
        ? ("pending" as const)
        : c.certainty,
    personKey: c.personKey && cited(c.personKey, c.quote) ? c.personKey : null,
  }));
  const used = new Set([
    ...reviewed.map((c) => c.personKey),
    ...relationships.flatMap((r) => [r.fromKey, r.toKey]),
    ...events.flatMap((e) => e.personKeys),
  ]);
  return {
    summary: unsupported.size
      ? "Hay parentescos que no se han podido verificar. Revisa las citas originales."
      : raw.summary,
    people: [...people.values()]
      .filter((p) => used.has(p.key))
      .map((p) => ({
        ...p,
        aliases: p.aliases.filter((alias) => mentions(text, alias)),
      })),
    claims: reviewed,
    relationships,
    events,
  };
}

export function matchDocumentPeople(
  extraction: Extraction,
  people: Person[],
  known: Relationship[],
) {
  const resolved = new Map<string, Person>();
  for (const item of extraction.people) {
    const {match}=matchPersonName(item,people);
    if(match)resolved.set(item.key,match);
  }
  // Two distinct keys may denote namesakes. A relationship must never collapse
  // into a self-link, nor should an incompatible match silently pick a branch.
  const ambiguous = new Set<string>();
  for (const r of extraction.relationships) {
    const from = resolved.get(r.fromKey),
      to = resolved.get(r.toKey);
    if (!from || !to) continue;
    if (
      familyLinkError(known, { fromId: from.id, toId: to.id, type: r.type })
    ) {
      ambiguous.add(r.fromKey);
      ambiguous.add(r.toKey);
    }
  }
  // Separate keys claiming the same identity can be two namesakes. Require
  // a decision for each one before combining their branches.
  const used = new Map<string, string>();
  for (const [key, person] of resolved) {
    const other = used.get(person.id);
    if (other !== undefined) {
      ambiguous.add(other);
      ambiguous.add(key);
    }
    used.set(person.id, key);
  }
  for (const key of ambiguous) resolved.delete(key);
  return resolved;
}

function surnames(name: string) {
  const parts = plain(name).split(" ");
  return parts.length >= 3 ? parts.slice(-2).join(" ") : null;
}

// Recompute suggestions when opening a document and again on confirmation.
// A relative may have been added after the original extraction.
export function documentCandidates(
  person: Person,
  links: Relationship[],
  people: Person[],
  known: Relationship[],
) {
  const results = new Map<string, string>();
  const incident = links.filter(
    (r) => r.fromId === person.id || r.toId === person.id,
  );
  const names = new Map(people.map((p) => [p.id, p.name]));
  const { candidates } = matchPersonName(person, people);
  for(const p of people)if(nickname(person.name,p.name))results.set(p.id,"Posible apodo");
  const matchingNames = new Set(candidates.map((p) => p.id));
  const familyName = surnames(person.name);
  for (const r of incident) {
    const outgoing = r.fromId === person.id;
    const other = outgoing ? r.toId : r.fromId;
    if (!names.has(other)) continue;
    for (const existing of known) {
      if (existing.fromId !== other && existing.toId !== other) continue;
      const id = existing.fromId === other ? existing.toId : existing.fromId;
      if (!names.has(id)) continue;
      const proposed = {
        fromId: outgoing ? id : other,
        toId: outgoing ? other : id,
        type: r.type,
      };
      if (
        relationshipIdentityKey(existing) !== relationshipIdentityKey(proposed)
      )
        continue;
      const kind = directKind(r.type);
      if (
        (kind === "mother" || kind === "father") &&
        directKind(existing.type) !== kind
      )
        continue;
      if (
        !matchingNames.has(id) &&
        !(outgoing && (kind === "mother" || kind === "father"))
      )
        continue;
      results.set(
        id,
        [
          names.get(existing.fromId),
          existing.type,
          "de",
          names.get(existing.toId),
        ].join(" "),
      );
    }
  }
  for (const p of candidates)
    if (!results.has(p.id)) results.set(p.id, "Nombre o apodo similar");
  if (familyName)
    for (const p of people) {
      if (!results.has(p.id) && surnames(p.name) === familyName)
        results.set(p.id, "Coinciden los apellidos");
    }
  return [...results].map(([id, reason]) => ({ id, reason }));
}

export function documentClaimError(
  personId: string | null,
  links: Relationship[],
  people: Person[],
  known: Relationship[],
  certainty: string,
): string | undefined {
  if (certainty === "contradictory")
    return "La cita contiene datos incompatibles o insuficientes para confirmar este parentesco.";
  const all = [...known, ...links];
  const visible = new Set(people.map((p) => p.id));
  const required = new Set(links.flatMap((r) => [r.fromId, r.toId]));
  if (personId) required.add(personId);
  const edges: FamilyLink[] = [];
  for (const link of links) {
    const error = familyLinkError(
      all.filter((r) => r !== link),
      link,
    );
    if (error) return error;
    const kind = directKind(link.type);
    if (kind === "sibling") {
      const parents = all.map((r) => parentChildEdge(r.fromId, r.toId, r.type));
      const parentsOf = (id: string) =>
        new Set(
          parents.flatMap((edge) => (edge && edge[1] === id ? [edge[0]] : [])),
        );
      const first = parentsOf(link.fromId),
        second = parentsOf(link.toId);
      if (!first.size && !second.size)
        return "Identifica primero al padre o a la madre de uno de los hermanos.";
      if (first.size && second.size && ![...first].some((id) => second.has(id)))
        return "Falta identificar qué padre o madre tienen en común.";
    }
    if (kind) edges.push(link);
    else {
      const branch = /^abuel[oa] (matern|patern)[oa]$/.exec(plain(link.type));
      const role = branch?.[1] === "matern" ? "mother" : "father";
      const parents = new Set(
        all
          .filter((r) => r.toId === link.toId && directKind(r.type) === role)
          .map((r) => r.fromId),
      );
      if (!branch || parents.size !== 1)
        return "Falta identificar el familiar intermedio para conectar esta rama.";
      edges.push({ ...link, toId: [...parents][0] });
    }
  }
  if (!required.size) return;
  if (!visible.size && edges.length) visible.add(edges[0].fromId);
  // Accept a whole chain in one claim only if every new member can be reached.
  let previous = -1;
  while (visible.size !== previous) {
    previous = visible.size;
    for (const edge of edges) {
      if (visible.has(edge.fromId)) visible.add(edge.toId);
      if (visible.has(edge.toId)) visible.add(edge.fromId);
    }
  }
  if ([...required].some((id) => !visible.has(id)))
    return "Vincula primero a alguien de esta rama con el árbol o confirma el parentesco que la conecta.";
}
