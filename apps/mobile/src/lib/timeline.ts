import { normalizeName, type Library, type Certainty } from "@raices/shared";

const months =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(
    " ",
  );
type Citation = {
  id: string;
  quote: string;
  segment?: string;
  start?: number;
  revised: boolean;
};
export type TimelineEntry = {
  id: string;
  source: string;
  title: string;
  document: boolean;
  description: string;
  year: number | null;
  day?: number;
  month?: number;
  place: string | null;
  certainty: Certainty;
  people: string[];
  citations: Citation[];
  conflict: boolean;
  alternatives: string[];
};

// The year belongs to the event. Only refine its precision if the cited
// material agrees on a single complete date for that year.
function precision(
  year: number | null,
  citations: Citation[],
  certainty: Certainty,
) {
  if (
    !year ||
    certainty === "approximate" ||
    certainty === "inferred" ||
    citations.some((c) => c.revised)
  )
    return {};
  const dates = new Map<string, { day: number; month: number }>();
  for (const c of citations) {
    const text = normalizeName(c.quote);
    if (
      /\b(hacia|sobre|aproximadamente|alrededor|quizas|entre|no|creo)\b|[¿?]/.test(
        text,
      )
    )
      return {};
    for (const m of text.matchAll(
      /\b(?:(\d{1,2}) de ([a-z]+) de (\d{4})|(\d{1,2})[/-](\d{1,2})[/-](\d{4})|(\d{4})-(\d{2})-(\d{2}))\b/g,
    )) {
      const day = Number(m[1] ?? m[4] ?? m[9]),
        month = m[2] ? months.indexOf(m[2]) + 1 : Number(m[5] ?? m[8]);
      if (
        Number(m[3] ?? m[6] ?? m[7]) !== year ||
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > new Date(Date.UTC(year, month, 0)).getUTCDate()
      )
        return {};
      dates.set(month + "-" + day, { day, month });
    }
  }
  return dates.size === 1 ? [...dates.values()][0] : {};
}
export function displayDate(
  e: Pick<TimelineEntry, "year" | "day" | "month" | "certainty">,
) {
  if (!e.year) return "Sin fecha";
  if (e.certainty === "approximate") return "Hacia " + e.year;
  if (e.certainty === "inferred") return e.year + " · Inferido";
  return e.day && e.month
    ? e.day + " de " + months[e.month - 1] + " de " + e.year
    : String(e.year);
}

export function timeline(data: Library, personId?: string) {
  const entries: TimelineEntry[] = [];
  const groups = new Map<string, TimelineEntry[]>();
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  if (personId && !names.has(personId)) return [];
  for (const item of [...data.conversations, ...(data.documents ?? [])]) {
    if (item.status !== "ready") continue;
    const doc = !("segments" in item);
    for (const event of item.events) {
      if (personId && !event.personIds.includes(personId)) continue;
      const citations: Citation[] = [];
      let certainty = event.certainty;
      let conflict = event.certainty === "contradictory";
      for (const id of new Set(event.claimIds)) {
        const claim = item.claims.find((c) => c.id === id);
        if (!claim) continue;
        const segment =
          "segments" in item && "segmentId" in claim
            ? item.segments.find((s) => s.id === claim.segmentId)
            : undefined;
        const text =
          "segments" in item
            ? (segment?.originalText ?? segment?.text)
            : (item.originalText ?? item.text);
        const quote = claim.originalQuote ?? claim.quote;
        if (!quote.trim() || !text?.includes(quote)) continue;
        conflict ||=
          claim.certainty === "contradictory" ||
          claim.evidence?.review === "contradictory";
        if (
          claim.certainty === "approximate" ||
          (claim.certainty === "inferred" && certainty !== "approximate") ||
          (claim.certainty === "pending" && certainty === "confirmed")
        ) {
          certainty = claim.certainty;
        }
        citations.push({
          id,
          quote,
          segment: segment?.id,
          start: segment?.start,
          revised:
            claim.originalQuote != null ||
            claim.originalStatement != null ||
            !!claim.evidence?.stale ||
            segment?.originalText != null ||
            ("originalText" in item && item.originalText != null),
        });
      }
      if (!citations.length) continue;
      const entry: TimelineEntry = {
        id: event.id,
        source: item.id,
        title: item.title,
        document: doc,
        description: event.description,
        place: event.place,
        certainty:
          conflict && certainty !== "approximate" && certainty !== "inferred"
            ? "contradictory"
            : certainty,
        year: event.year,
        ...precision(event.year, citations, certainty),
        people: event.personIds.flatMap((id) => names.get(id) ?? []),
        citations,
        conflict,
        alternatives: [],
      };
      entries.push(entry);
      const type = normalizeName(event.type);
      const fact = /^(nacimiento|nacio|birth)$/.test(type)
        ? "birth"
        : /^(muerte|fallecio|murio|death|defuncion|fallecimiento)$/.test(type)
          ? "death"
          : null;
      if (fact && event.personIds.length === 1 && event.year) {
        const key = fact + "/" + event.personIds[0],
          group = groups.get(key) ?? [];
        group.push(entry);
        groups.set(key, group);
      }
    }
  }
  for (const group of groups.values()) {
    for (const entry of group) {
      const other = group.filter(
        (e) =>
          e.year !== entry.year ||
          (e.day &&
            entry.day &&
            (e.day !== entry.day || e.month !== entry.month)),
      );
      entry.alternatives = [...new Set(other.map(displayDate))];
    }
  }
  return entries.sort(
    (a, b) =>
      (a.year ?? Infinity) - (b.year ?? Infinity) ||
      (a.month ?? 13) - (b.month ?? 13) ||
      (a.day ?? 32) - (b.day ?? 32) ||
      a.description.localeCompare(b.description, "es") ||
      a.id.localeCompare(b.id),
  );
}
