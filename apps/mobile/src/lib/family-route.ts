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
export function familyRoute(data: Library, start: string, end: string) {
  const ids = new Set(data.people.map((p) => p.id));
  if (!ids.has(start) || !ids.has(end) || start === end) return [];
  const citations = new Map<string, Citation[]>();
  for (const item of [...data.conversations, ...(data.documents ?? [])]) {
    if (item.status !== "ready") continue;
    const links = "segments" in item ? item.evidenceLinks : item.relationships;
    for (const link of links ?? data.relationships ?? []) {
      const c = item.claims.find((c) => c.id === link.claimId);
      if (!c) continue;
      const segment =
        "segments" in item && "segmentId" in c
          ? item.segments.find((s) => s.id === c.segmentId)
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
  const adjacent = new Map<string, Step[]>();
  for (const link of data.relationships ?? []) {
    if (!ids.has(link.fromId) || !ids.has(link.toId)) continue;
    const sources = citations.get(relationshipIdentityKey(link)) ?? [];
    const supported = sources.some((s) => s.verified);
    for (const [from, to] of [
      [link.fromId, link.toId],
      [link.toId, link.fromId],
    ]) {
      const steps = adjacent.get(from) ?? [];
      steps.push({
        from,
        to,
        link,
        sources,
        supported,
        kind: category(link.type),
      });
      adjacent.set(from, steps);
    }
  }
  // Prefer a complete chain of cited edges over a shorter unverified shortcut.
  for (const requireEvidence of [true, false]) {
    const queue = [start],
      previous = new Map<string, Step>();
    for (let i = 0; i < queue.length; i++) {
      for (const step of adjacent.get(queue[i]) ?? []) {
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
