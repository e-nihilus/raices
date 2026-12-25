import {
  nickname,
  directKind,
  normalizeName,
  relationshipIdentityKey,
  type Extraction,
  type Person,
  type Relationship,
} from "@raices/shared";

const words = (value: string) =>
  normalizeName(value)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function possibleName(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = (a.length <= b.length ? [a, b] : [b, a]).map((name) =>
    name.split(" "),
  );
  // A speaker can omit a given name or one of the surnames. Keep the order
  // and a given name; sharing surnames alone is insufficient.
  let index = 0;
  for (const token of long) if (token === short[index]) index++;
  if (
    index === short.length &&
    (short[0] === long[0] ||
      (short.length >= 3 && long.slice(0, -2).includes(short[0])))
  )
    return true;
  // A one-letter transcription difference in a name is a review candidate.
  if (short.length !== long.length || short.length < 2) return false;
  const differences = short
    .map((token, i) => [token, long[i]])
    .filter(([x, y]) => x !== y);
  if (differences.length !== 1) return false;
  const [x, y] = differences[0];
  if (x.length < 4 || y.length < 4 || Math.abs(x.length - y.length) > 1)
    return false;
  let i = 0;
  while (x[i] === y[i]) i++;
  if (x.length === y.length) return x.slice(i + 1) === y.slice(i + 1);
  return x.length < y.length
    ? x.slice(i) === y.slice(i + 1)
    : x.slice(i + 1) === y.slice(i);
}

export function matchPersonName(
  item: Pick<Person, "name" | "aliases">,
  people: Person[],
) {
  const name = words(item.name);
  const mentioned = [name, ...item.aliases.map(words)].filter(Boolean);
  const candidates = people.filter((p) =>
    [p.name, ...p.aliases]
      .map(words)
      .some((known) => mentioned.some((value) => possibleName(value, known))),
  );
  const match =
    candidates.length === 1 &&
    name.includes(" ") &&
    words(candidates[0].name) === name
      ? candidates[0]
      : undefined;
  return { candidates, match, short: !name.includes(" ") };
}

// Even an exact name needs review if independent records give different
// birth years. A multi-person event cannot identify who was born.
export async function birthConflicts(
  db: import("./db.ts").Sql,
  family: string,
  extraction: Extraction,
) {
  const conflicts = new Set<string>();
  const births = extraction.events.filter(
    (e) =>
      e.year != null &&
      e.personKeys.length === 1 &&
      /^(nacimiento|birth|nacio)$/.test(words(e.type)),
  );
  if (!births.length) return conflicts;
  const known = await db.all(
    `SELECT ep.person_id,e.type,e.year FROM events e JOIN event_people ep ON e.id=ep.event_id
 JOIN conversations c ON c.id=e.conversation_id WHERE c.family_id=? AND e.year IS NOT NULL AND (SELECT COUNT(*) FROM event_people WHERE event_id=e.id)=1
 UNION ALL SELECT ep.person_id,e.type,e.year FROM document_events e JOIN document_event_people ep ON e.id=ep.event_id
 JOIN documents d ON d.id=e.document_id WHERE d.family_id=? AND e.year IS NOT NULL AND (SELECT COUNT(*) FROM document_event_people WHERE event_id=e.id)=1`,
    [family, family],
  );
  for (const event of births)
    for (const previous of known) {
      if (
        previous.year !== event.year &&
        /^(nacimiento|birth|nacio)$/.test(words(previous.type))
      )
        conflicts.add(
          JSON.stringify([event.personKeys[0], previous.person_id]),
        );
    }
  return conflicts;
}
/** A short mention is safe to reuse only when the quotation names both
 * people and describes the relationship already recorded between them. */
export function corroboratedIdentity(
  item: Extraction["people"][number],
  candidates: Person[],
  extraction: Extraction,
  exactPeople: Map<string, Person | undefined>,
  known: Relationship[],
) {
  if (candidates.length !== 1) return undefined;
  const candidate = candidates[0];
  const mention = words(item.name);
  if (
    nickname(item.name, candidate.name) ||
    !candidate.aliases.map(words).includes(mention)
  )
    return undefined;
  for (const r of extraction.relationships) {
    if (r.fromKey !== item.key && r.toKey !== item.key) continue;
    const outgoing = r.fromKey === item.key;
    const anchor = exactPeople.get(outgoing ? r.toKey : r.fromKey);
    if (!anchor || anchor.id === candidate.id) continue;
    const claim = extraction.claims.find((c) => c.key === r.claimKey);
    const quote = " " + words(claim?.quote || "") + " ";
    // Require a multiword name for the identified speaker/relative in the quote.
    if (
      !quote.includes(" " + mention + " ") ||
      ![anchor.name, ...anchor.aliases]
        .map(words)
        .some((n) => n.includes(" ") && quote.includes(" " + n + " "))
    )
      continue;
    const kind = directKind(r.type);
    const terms: Partial<
      Record<NonNullable<ReturnType<typeof directKind>>, RegExp>
    > = {
      father: /\b(padre|papa|father)\b/,
      mother: /\b(madre|mama|mother)\b/,
      sibling: /\b(herman[oa]s?|brother|sister)\b/,
      partner: /\b(pareja|novi[oa]|espos[oa]|spouse|partner)\b/,
    };
    if (!kind || !terms[kind]?.test(quote)) continue;
    const proposed = {
      fromId: outgoing ? candidate.id : anchor.id,
      toId: outgoing ? anchor.id : candidate.id,
      type: r.type,
    };
    if (
      known.some(
        (link) =>
          directKind(link.type) === kind &&
          relationshipIdentityKey(link) === relationshipIdentityKey(proposed),
      )
    )
      return candidate;
  }
  return undefined;
}
