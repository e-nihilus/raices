import {
  normalizeName,
  parentChildEdge,
  directKind,
  type Library,
} from "./index.ts";
const clean = (text: string) =>
  normalizeName(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Only use unambiguous, complete assertions. A negative is not an inverse.
export function directionIssue(
  quote: string,
  from: string,
  to: string,
  type: string,
) {
  const expected = parentChildEdge("from", "to", type);
  if (!expected) return;
  const left = clean(from),
    right = clean(to);
  if (!left || !right || left === right) return;
  for (const sentence of quote.split(/[.;!\n]/)) {
    const text = clean(sentence);
    for (const role of ["madre", "padre", "hijo", "hija"]) {
      const article = role === "madre" || role === "hija" ? "la" : "el";
      for (const reversed of [false, true]) {
        const a = reversed ? right : left,
          b = reversed ? left : right;
        for (const verb of ["es", "era"]) {
          const literal = [
            a + " " + verb + " " + role + " de " + b,
            a + " " + verb + " " + article + " " + role + " de " + b,
            article + " " + role + " de " + b + " " + verb + " " + a,
          ];
          const negative = a + " no " + verb + " " + role + " de " + b;
          if (
            text === negative ||
            text ===
              negative.replace(
                " " + role + " ",
                " " + article + " " + role + " ",
              )
          )
            return "La cita contiene una negación. Comprueba el parentesco.";
          if (!literal.includes(text)) continue;
          const observed = parentChildEdge(
            reversed ? "to" : "from",
            reversed ? "from" : "to",
            role,
          )!;
          if (expected[0] !== observed[0])
            return "La dirección del parentesco está invertida respecto a la cita.";
          const kind = directKind(type);
          if (
            (kind === "father" || kind === "mother") &&
            (role === "madre" || role === "padre") &&
            kind !== directKind(role)
          )
            return "El papel de padre o madre no coincide con la cita.";
        }
      }
    }
  }
}

type Version = {
  year: number;
  source: string;
  title: string;
  claim: string;
  quote: string;
  document: boolean;
  segment?: string;
  approximate: boolean;
};
export function conflictingDates(data: Library, conversationId?: string) {
  const groups = new Map<
    string,
    { personId: string; name: string; fact: string; versions: Version[] }
  >();
  const seen = new Set<string>();
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  for (const item of [...data.conversations, ...(data.documents ?? [])]) {
    if (item.status !== "ready" || !item.events.length) continue;
    const claims = new Map(item.claims.map((c) => [c.id, c] as const));
    const segments =
      "segments" in item
        ? new Map(item.segments.map((s) => [s.id, s]))
        : undefined;
    for (const e of item.events) {
      if (e.personIds.length !== 1 || !e.year) continue;
      const name = names.get(e.personIds[0]);
      const kind = clean(e.type);
      const fact = /^(nacio|nacimiento|birth)$/.test(kind)
        ? "Nacimiento"
        : /^(fallecimiento|defuncion|muerte|fallecio|murio|death)$/.test(kind)
          ? "Fallecimiento"
          : null;
      if (!name || !fact) continue;
      const key = JSON.stringify([e.personIds[0], fact]);
      for (const id of e.claimIds) {
        const c = claims.get(id);
        if (!c || (c.personId && c.personId !== e.personIds[0])) continue;
        const quote = c.originalQuote ?? c.quote;
        const seg =
          "segments" in item && "segmentId" in c
            ? segments?.get(c.segmentId)
            : undefined;
        const text =
          "segments" in item
            ? (seg?.originalText ?? seg?.text)
            : (item.originalText ?? item.text);
        if (
          !quote.trim() ||
          !text?.includes(quote) ||
          !clean(quote).split(" ").includes(String(e.year))
        )
          continue;
        const identity = JSON.stringify([
          key,
          "segments" in item,
          item.id,
          id,
          e.year,
        ]);
        if (seen.has(identity)) continue;
        seen.add(identity);
        const group = groups.get(key) ?? {
          personId: e.personIds[0],
          name,
          fact,
          versions: [] as Version[],
        };
        group.versions.push({
          year: e.year,
          source: item.id,
          title: item.title,
          claim: id,
          quote,
          segment: seg?.id,
          document: !("segments" in item),
          approximate: ["inferred", "approximate"].includes(e.certainty),
        });
        groups.set(key, group);
      }
    }
  }
  return [...groups.values()].filter(
    (g) =>
      (conversationId === undefined ||
        g.versions.some((v) => !v.document && v.source === conversationId)) &&
      new Set(g.versions.map((v) => v.year)).size > 1,
  );
}
