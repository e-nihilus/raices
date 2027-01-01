import { z } from "zod";
import {
  normalizeName,
  type Library,
  type Conversation,
  type FamilyDocument,
  formatTime,
} from "./index.ts";
export const mediaEdit = z
  .object({
    revision: z.number().int().nonnegative(),
    policy: z.enum(["archive", "include", "exclude"]),
    subjects: z.array(z.uuid()).max(100),
    tags: z.array(z.string().trim().min(1).max(48)).max(16),
  })
  .strict();
export type MediaSettings = z.infer<typeof mediaEdit> & { canEdit: boolean };
export const photoVocabulary = [
  "interior",
  "exterior",
  "playa",
  "montaña",
  "campo",
  "calle",
  "jardín",
  "casa",
  "escuela",
  "iglesia",
  "celebración",
  "mesa",
  "pastel",
  "flores",
  "coche",
  "bicicleta",
  "barco",
  "árboles",
  "mar",
  "libro",
  "instrumento musical",
  "juguetes",
  "animales",
  "nieve",
] as const;
export type Piece = Conversation | FamilyDocument;
export const photo = (item: Piece) =>
  !("segments" in item) && item.mimeType.startsWith("image/");
export function profilePieces(data: Library, id: string) {
  if (!data.people.some((p) => p.id === id)) return [];
  return [...data.conversations, ...(data.documents ?? [])].filter(
    (item) =>
      item.status === "ready" &&
      item.media?.policy === "include" &&
      item.media.subjects.includes(id),
  );
}
export type Paragraph = {
  correction?: string;
  approximate?: boolean;
  id: string;
  source: string;
  title: string;
  segment?: string;
  claim?: string;
  location: string;
  text: string;
  warning: string;
  year?: number;
};
export type Story = {
  paragraphs: Paragraph[];
  selected: string[];
  reviewed: boolean;
  stamp: string;
};
export function biography(data: Library, id: string) {
  const rows: Paragraph[] = [];
  const facts = new Map<string, Paragraph[]>();
  for (const item of profilePieces(data, id)) {
    const audio = "segments" in item;
    for (const c of item.claims) {
      const events = item.events.filter(
        (e) => e.personIds.includes(id) && e.claimIds.includes(c.id),
      );
      const links = audio ? item.evidenceLinks : item.relationships;
      const linked = links?.some(
        (r) => r.claimId === c.id && (r.fromId === id || r.toId === id),
      );
      if (c.personId !== id && !events.length && !linked) continue;
      const segment =
        audio && "segmentId" in c
          ? item.segments.find((s) => s.id === c.segmentId)
          : undefined;
      const original = audio
        ? (segment?.originalText ?? segment?.text)
        : (item.originalText ?? item.text);
      const quote = c.originalQuote ?? c.quote;
      if (!quote.trim() || !original?.includes(quote)) continue;
      const event = events.length === 1 ? events[0] : undefined;
      const year =
        event?.year && quote.split(/\D+/).includes(String(event.year))
          ? event.year
          : undefined;
      const revised =
        c.originalQuote != null ||
        c.originalStatement != null ||
        segment?.originalText != null ||
        (!audio && item.originalText != null) ||
        c.evidence?.stale;
      const doubt =
        c.certainty !== "confirmed" ||
        events.some((e) => e.certainty !== "confirmed") ||
        (c.evidence &&
          (c.evidence.reasoning !== "direct" ||
            c.evidence.review !== "supported")) ||
        ("reviewReason" in c && c.reviewReason) ||
        ("blockReason" in c && c.blockReason);
      const location = segment
        ? formatTime(segment.start)
        : ("passages" in c
            ? c.passages
                ?.map((p) => "Pág. " + p.page + " · " + p.zone)
                .join(", ")
            : "") || "Cita documental";
      const row: Paragraph = {
        id: c.id,
        source: item.id,
        title: item.title,
        location,
        segment: segment?.id,
        claim: c.id,
        year,
        approximate:
          year &&
          [event?.certainty, c.certainty].some(
            (v) => v === "approximate" || v === "inferred",
          )
            ? true
            : undefined,
        text:
          (audio ? "En el testimonio se recuerda" : "En el documento consta") +
          " «" +
          quote +
          "»",
        warning: revised
          ? "Hay correcciones posteriores. Se cita la versión original."
          : c.certainty === "contradictory" ||
              c.evidence?.review === "contradictory"
            ? "Dato en contradicción."
            : doubt
              ? "Dato pendiente o incierto."
              : "",
      };
      rows.push(row);
      const kind = normalizeName(event?.type ?? "");
      const fact = /^(nacio|nacimiento|birth)$/.test(kind)
        ? "nacimiento"
        : /^(fallecimiento|murio|muerte|fallecio|defuncion|death)$/.test(kind)
          ? "fallecimiento"
          : null;
      if (fact && year && event?.personIds.length === 1)
        facts.set(fact, [...(facts.get(fact) ?? []), row]);
    }
  }
  for (const [fact, group] of facts)
    if (new Set(group.map((p) => p.year)).size > 1)
      for (const p of group)
        p.warning = (
          "Versiones incompatibles del año de " +
          fact +
          ". " +
          p.warning
        ).trim();
  return rows.sort(
    (a, b) =>
      (a.year ?? Infinity) - (b.year ?? Infinity) || a.id.localeCompare(b.id),
  );
}

export function readingText(
  title: string,
  summary: string,
  paragraphs: string[],
) {
  return [title, summary, ...paragraphs]
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n\n");
}

export function readingPhotos(
  memory: Conversation,
  documents: FamilyDocument[],
) {
  if (memory.status !== "ready" || memory.media?.policy !== "include")
    return [];
  const subjects = new Set(memory.media.subjects);
  return documents.filter(
    (doc) =>
      doc.status === "ready" &&
      photo(doc) &&
      doc.media?.policy === "include" &&
      doc.media.subjects.some((id) => subjects.has(id)),
  );
}
