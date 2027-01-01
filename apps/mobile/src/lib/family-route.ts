import { libraryIndex } from "./library-index";
import {
  directKind,
  familyVariant,
  normalizeName,
  relationshipIdentityKey,
  type Library,
  type Relationship,
} from "@raices/shared";

export function category(type: string) {
  const variant = familyVariant(type);
  if (variant === "adoptedChild" || variant === "adoptiveParent")
    return "Adopción";
  if (variant === "former") return "Pareja anterior";
  if (directKind(type) === "partner") return "Pareja";
  if (directKind(type) === "sibling")
    return variant === "half" ? "Medios hermanos" : "Hermanos";
  if (directKind(type)) return "Filiación";
  if (
    /^(suegr[ao]|cunad[ao]|yerno|nuera|hijastr[ao]|padrastro|madrastra)$/.test(
      normalizeName(type),
    )
  )
    return "Afinidad";
  return "Otro vínculo registrado";
}
type Citation = {
  id: string;
  title: string;
  quote: string;
  claim: string;
  segment?: string;
  verified: boolean;
  locations: string[];
};
type Step = {
  from: string;
  to: string;
  link: Relationship;
  kind: string;
  sources: Citation[];
  supported: boolean;
};
export function familyRoute(
  data: Library,
  start: string,
  end: string,
  index = libraryIndex(data),
) {
  const ids = index.people;
  if (!ids.has(start) || !ids.has(end) || start === end) return [];
  const citations = relationshipCitations(data, index);
  // Visit only incident edges and keep their original tie-breaking order.
  const adjacent = new Map<string, Step[]>();
  function stepsFrom(from: string) {
    const cached = adjacent.get(from);
    if (cached) return cached;
    const steps: Step[] = [];
    for (const link of index.linksFor(from)) {
      const to = link.fromId === from ? link.toId : link.fromId;
      if (!ids.has(to)) continue;
      const sources = citations.get(relationshipIdentityKey(link)) ?? [];
      steps.push({
        from,
        to,
        link,
        sources,
        supported: sources.some((s) => s.verified),
        kind: category(link.type),
      });
    }
    adjacent.set(from, steps);
    return steps;
  }
  // Prefer a complete chain of cited edges over a shorter unverified shortcut.
  for (const requireEvidence of [true, false]) {
    const queue = [start],
      previous = new Map<string, Step>();
    for (let i = 0; i < queue.length; i++) {
      for (const step of stepsFrom(queue[i])) {
        if (
          step.to === start ||
          previous.has(step.to) ||
          (requireEvidence && !step.supported)
        )
          continue;
        previous.set(step.to, step);
        if (step.to === end) {
          const path: Step[] = [];
          for (let at = end; at !== start;) {
            const edge = previous.get(at)!;
            path.push(edge);
            at = edge.from;
          }
          return path.reverse();
        }
        queue.push(step.to);
      }
    }
  }
  return [];
}

export function relationshipCitations(
  data: Library,
  index = libraryIndex(data),
  profileId?: string,
) {
  const citations = new Map<string, Citation[]>();
  for (const item of [...data.conversations, ...(data.documents ?? [])]) {
    if (
      item.status !== "ready" ||
      (profileId && item.media?.policy === "exclude")
    )
      continue;
    const links = "segments" in item ? item.evidenceLinks : item.relationships;
    for (const link of links ?? index.linksForClaims(item)) {
      if (profileId && link.fromId !== profileId && link.toId !== profileId)
        continue;
      if ("segments" in item && link.sourceDocumentId) continue;
      const c = index.claims(item).get(link.claimId);
      if (!c) continue;
      const segment =
        "segments" in item && "segmentId" in c
          ? index.segments(item).get(c.segmentId)
          : undefined;
      const text =
        "segments" in item
          ? (segment?.originalText ?? segment?.text)
          : (item.originalText ?? item.text);
      const quote = c.originalQuote ?? c.quote;
      if (!quote.trim() || !text?.includes(quote)) continue;
      const key = relationshipIdentityKey(link),
        list = citations.get(key) ?? [];
      const verified =
        c.certainty === "confirmed" &&
        !c.originalQuote &&
        !c.originalStatement &&
        !segment?.originalText &&
        !("originalText" in item && item.originalText != null) &&
        !("blockReason" in c && c.blockReason) &&
        !("reviewReason" in c && c.reviewReason) &&
        (!c.evidence ||
          (!c.evidence.stale &&
            c.evidence.review === "supported" &&
            c.evidence.reasoning === "direct"));
      list.push({
        id: item.id,
        title: item.title,
        quote,
        claim: c.id,
        segment: segment?.id,
        verified,
        locations:
          "passages" in c
            ? (c.passages?.map((p) => "Pág. " + p.page + " · " + p.zone) ?? [])
            : [],
      });
      citations.set(key, list);
    }
  }
  return citations;
}
