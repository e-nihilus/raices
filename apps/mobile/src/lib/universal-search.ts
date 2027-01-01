import {
  certaintyLabels,
  formatTime,
  normalizeName,
  type Library,
  type Piece,
} from "@raices/shared";
import { kinshipLabels, requestedKinship } from "../components/family-kinship";
import { homonymLabels } from "./person-labels";
import type { LibraryIndex } from "./library-index";

export const categories = [
  "Personas",
  "Recuerdos",
  "Fragmentos",
  "Documentos",
  "Acontecimientos",
] as const;
type Category = (typeof categories)[number];
type Target =
  | { kind: "person"; id: string }
  | { kind: "memory"; id: string; segment?: string }
  | { kind: "document"; id: string; citation?: string };
export type Hit = {
  title: string;
  detail: string;
  target: Target;
  rank: number;
  pending?: boolean;
};

function excerpt(raw: string, term: string) {
  const text = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  const start = Math.max(0, normalizeName(text).indexOf(term) - 55);
  return (
    (start ? "…" : "") +
    text.slice(start, start + 165) +
    (text.length > start + 165 ? "…" : "")
  );
}

// Only the current library snapshot is reachable. Keep normalized text in
// memory, and never materialize transcripts for a blank search.
export function createUniversalSearch(
  data: Library,
  index: LibraryIndex,
  reference?: string | null,
) {
  const texts = new WeakMap<object, string>();
  const documents = new WeakMap<object, string>();
  function normalized(row: object, value: string, cache = texts) {
    let text = cache.get(row);
    if (text === undefined) {
      text = normalizeName(value);
      cache.set(row, text);
    }
    return text;
  }
  const origin = reference ? index.people.get(reference) : undefined;
  let labels: Map<string, string> | undefined;
  let homonyms: Map<string, string> | undefined;
  const visible = (source: Piece) => source.media?.policy !== "exclude";
  return (query: string) => {
    const term = normalizeName(query);
    const groups: Record<Category, Hit[]> = {
      Personas: [],
      Recuerdos: [],
      Fragmentos: [],
      Documentos: [],
      Acontecimientos: [],
    };
    const role = requestedKinship(term);
    const result = { groups, role, origin: origin?.name };
    if (!term) return result;
    if ((role || index.duplicateNames.size) && origin)
      labels ??= kinshipLabels(
        origin.id,
        data.relationships ?? [],
        index.familyGraph,
        data.genderOverrides,
      );
    if (index.duplicateNames.size)
      homonyms ??= homonymLabels(
        {
          ...data,
          conversations: data.conversations.filter(visible),
          documents: data.documents?.filter(visible),
        },
        index.duplicateNames,
        labels ?? new Map(),
      );
    const related = new Set<string>();
    const score = (value: string) =>
      value === term
        ? 4
        : value.startsWith(term)
          ? 3
          : value.includes(term)
            ? 2
            : 0;
    for (const p of data.people) {
      const label = role ? labels?.get(p.id) : undefined;
      const relation = label && normalizeName(label);
      const kin =
        role &&
        (relation === role ||
          relation?.replace(/ (materna|paterna|materno|paterno)$/, "") ===
            role);
      const rank = kin
        ? 5
        : Math.max(
            ...[p.name, ...p.aliases].map((v) => score(normalizeName(v))),
          );
      if (!rank) continue;
      related.add(p.id);
      groups.Personas.push({
        title: homonyms?.get(p.id) ?? p.name,
        detail: homonyms?.has(p.id)
          ? ""
          : [kin && label, ...p.aliases].filter(Boolean).join(" · "),
        target: { kind: "person", id: p.id },
        rank,
        pending: !!p.candidateIds.length,
      });
    }
    for (const item of [...data.conversations, ...(data.documents ?? [])]) {
      if (!visible(item)) continue;
      const audio = "segments" in item;
      const ready = item.status === "ready";
      const id = item.id;
      const linked =
        (audio ? item.participantIds : item.personIds)?.some((p) =>
          related.has(p),
        ) ||
        (item.media?.policy === "include" &&
          item.media.subjects.some((p) => related.has(p)));
      const titleRank = score(normalizeName(item.title));
      const summary = ready && normalized(item, item.summary).includes(term);
      const linkedSegments = new Set<string>();
      let citation: string | undefined;
      let associated = linked;
      if (ready)
        for (const claim of item.claims) {
          const person = claim.personId && related.has(claim.personId);
          if (person) associated = true;
          if ("segmentId" in claim) {
            if (person) linkedSegments.add(claim.segmentId);
          } else if (
            !audio &&
            claim.quote.trim() &&
            (person || normalized(claim, claim.quote).includes(term)) &&
            item.text.includes(claim.quote)
          ) {
            if (normalized(claim, claim.quote).includes(term))
              citation = claim.id;
            else if (person) citation ??= claim.id;
          }
        }
      if (audio) {
        let fragment = false;
        if (ready)
          for (const s of item.segments) {
            const literal = normalized(s, s.text).includes(term);
            if (!literal && !linkedSegments.has(s.id)) continue;
            fragment = true;
            groups.Fragmentos.push({
              get title() {
                return excerpt(s.text, term);
              },
              detail: [
                item.title,
                formatTime(s.start),
                !literal && "Persona vinculada",
              ]
                .filter(Boolean)
                .join(" · "),
              target: { kind: "memory", id, segment: s.id },
              rank: literal ? 2 : 1,
            });
          }
        const rank =
          titleRank ||
          (summary || fragment
            ? 2
            : associated ||
                (ready && term.includes(" ") && index.matchesMemory(item, term))
              ? 1
              : 0);
        if (rank)
          groups.Recuerdos.push({
            title: item.title,
            get detail() {
              return summary
                ? excerpt(item.summary, term)
                : associated
                  ? "Persona vinculada"
                  : fragment
                    ? "Coincidencia en la transcripción"
                    : new Date(item.createdAt).toLocaleDateString("es-ES");
            },
            target: { kind: "memory", id },
            rank,
          });
      } else {
        const content =
          ready && normalized(item, item.text, documents).includes(term);
        const meta = normalizeName(
          [item.author, item.approximateDate, item.fileName].join(" "),
        ).includes(term);
        const rank =
          titleRank || (summary || content || meta ? 2 : associated ? 1 : 0);
        if (rank)
          groups.Documentos.push({
            title: item.title,
            get detail() {
              return content
                ? excerpt(item.text, term)
                : summary
                  ? excerpt(item.summary, term)
                  : [item.author, item.approximateDate, item.fileName]
                      .filter(Boolean)
                      .join(" · ");
            },
            target: { kind: "document", id, citation },
            rank,
          });
      }
      if (!ready) continue;
      for (const event of item.events) {
        const title = [event.year, event.place, event.description]
          .filter(Boolean)
          .join(" · ");
        const rank =
          score(normalized(event, title)) ||
          (event.personIds.some((p) => related.has(p)) ? 1 : 0);
        if (!rank) continue;
        // Only offer events with an actual, navigable citation in this source.
        for (const key of event.claimIds) {
          const c = index.claims(item).get(key);
          if (!c) continue;
          const s =
            audio && "segmentId" in c
              ? index.segments(item).get(c.segmentId)
              : undefined;
          const quote = c.originalQuote ?? c.quote;
          const source = audio
            ? (s?.originalText ?? s?.text)
            : (item.originalText ?? item.text);
          if (!quote.trim() || !source?.includes(quote)) continue;
          const target: Target = audio
            ? { kind: "memory", id, segment: s?.id }
            : { kind: "document", id, citation: key };
          groups.Acontecimientos.push({
            title,
            detail: [
              item.title,
              certaintyLabels[
                event.certainty === "contradictory" ||
                c.certainty === "contradictory" ||
                c.evidence?.review === "contradictory"
                  ? "contradictory"
                  : event.certainty === "confirmed"
                    ? c.certainty
                    : event.certainty
              ],
              c.evidence?.stale && "Revisar cita",
            ]
              .filter(Boolean)
              .join(" · "),
            target,
            rank,
          });
          break;
        }
      }
    }
    for (const category of categories)
      groups[category].sort((a, b) => b.rank - a.rank);
    return result;
  };
}
