import { normalizeName } from "@raices/shared";
import type { Extraction, Segment, SummaryProposal } from "@raices/shared";

// Require a self-contained affirmative statement. Never supply an identity
// for the speaker or create an edge from the account holder.
function branch(segment: Segment) {
  if (
    segment.originalText != null ||
    /[?¿"«»]|\b(no|quiza|quizas|creo|pero|si|duda|posible|tal vez|o)\b/iu.test(
      normalizeName(segment.text),
    )
  )
    return;
  const match = segment.text.match(
    /^(?:(?:Luego|Pues|Y),?\s+)?[Pp]or parte de mi (padre|madre),? (?:está |estaba |es )?mi (tío|tía|primo|prima|abuelo|abuela) (\p{Lu}\p{L}+)(?=[.,!]|$| (?:con|y|que)\b)/u,
  );
  if (!match) return;
  const [, parent, role, name] = match;
  return {
    role,
    name,
    quote: match[0],
    statement: `${name} es ${role} de quien habla por la rama ${parent === "padre" ? "paterna" : "materna"}`,
  };
}

export function restoreBranchContext(
  facts: Extraction,
  segments: Segment[],
): Extraction {
  const sources = new Map(segments.map((s) => [s.id, branch(s)]));
  const linked = new Set(facts.relationships.map((r) => r.claimKey));
  return {
    ...facts,
    claims: facts.claims.map((c) => {
      const b = sources.get(c.segmentId);
      if (
        !b ||
        linked.has(c.key) ||
        c.certainty === "contradictory" ||
        c.quote !== `mi ${b.role} ${b.name}` ||
        !c.statement.startsWith(`${b.name} es ${b.role} `) ||
        !/no se especifica|se desconoce|rama desconocida/i.test(c.statement)
      )
        return c;
      return {
        ...c,
        quote: b.quote,
        statement: b.statement + ".",
        certainty: "pending" as const,
      };
    }),
  };
}

export function proposeSummary(
  summary: string,
  segments: Segment[],
): SummaryProposal | undefined {
  const candidates = segments.map((s) => ({ s, b: branch(s) }));
  for (const { s, b } of candidates) {
    if (!b || candidates.filter((x) => x.b?.name === b.name).length !== 1)
      continue;
    const prefix = `${b.name} es ${b.role} del hablante`;
    const before = summary.match(
      new RegExp(
        `(?:^|[.?!]\\s+)(${prefix}(?:, pero|;|,) (?:no se especifica de qué lado de la familia|se desconoce la rama familiar))(?=[.;]|$)`,
        "u",
      ),
    )?.[1];
    if (!before || summary.indexOf(before) !== summary.lastIndexOf(before))
      continue;
    return {
      before,
      after: b.statement,
      summary: summary.replace(before, b.statement),
      segmentId: s.id,
      quote: s.text,
    };
  }
}
