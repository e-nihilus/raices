import { libraryIndex } from "./library-index";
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
  fact?: "birth" | "death";
  id: string;
  source: string;
  title: string;
  document: boolean;
  description: string;
  year: number | null;
  endYear?: number;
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
  const literal = normalizeName(citations.map((c) => c.quote).join(" "));
  const range = literal.match(
    /\b(?:entre (\d{4}) y (\d{4})|(\d{4})\s*(?:-|–|a|hasta)\s*(\d{4}))\b/,
  );
  if (
    range &&
    Number(range[1] ?? range[3]) === year &&
    Number(range[2] ?? range[4]) > year &&
    literal.match(/\b\d{4}\b/g)?.length === 2 &&
    !/\b(no|creo|quizas)\b|[¿?]/.test(literal)
  )
    return { endYear: Number(range[2] ?? range[4]) };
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
  const partial = literal.match(/\b([a-z]+) de (\d{4})\b/);
  if (
    !dates.size &&
    partial &&
    Number(partial[2]) === year &&
    months.includes(partial[1]) &&
    literal.match(/\b\d{4}\b/g)?.length === 1
  )
    return { month: months.indexOf(partial[1]) + 1 };
  return dates.size === 1 ? [...dates.values()][0] : {};
}
export function displayDate(
  e: Pick<TimelineEntry, "year" | "day" | "month" | "endYear" | "certainty">,
) {
  if (!e.year) return "Sin fecha";
  if (e.certainty === "approximate") return "Hacia " + e.year;
  if (e.certainty === "inferred") return e.year + " · Inferido";
  if (e.endYear) return e.year + "–" + e.endYear;
  if (e.month && !e.day) return months[e.month - 1] + " de " + e.year;
  return e.day && e.month
    ? e.day + " de " + months[e.month - 1] + " de " + e.year
    : String(e.year);
}

export function timeline(
  data: Library,
  personId?: string,
  index = libraryIndex(data),
) {
  const entries: TimelineEntry[] = [];
  const groups = new Map<string, TimelineEntry[]>();
  const names = index.people;
  if (personId && !names.has(personId)) return [];
  for (const item of [...data.conversations, ...(data.documents ?? [])]) {
    if (
      item.status !== "ready" ||
      (personId && item.media?.policy === "exclude")
    )
      continue;
    const doc = !("segments" in item);
    const linked = new Set(item.events.flatMap((e) => e.claimIds));
    const dated = item.claims.flatMap((c) => {
      const quote = c.originalQuote ?? c.quote;
      const years = quote.match(/\b[12]\d{3}\b/g);
      if (
        linked.has(c.id) ||
        !years ||
        c.originalQuote != null ||
        c.evidence?.stale ||
        /[¿?]|\b(no|nunca|quizas)\b/.test(normalizeName(quote)) ||
        !/\b(nacio|murio|fallecio|se caso|se mudo|vivio|trabajo|emigro|naci|vivi|me case|me mude|nacimiento|matrimonio|defuncion)\b/.test(
          normalizeName(quote),
        )
      )
        return [];
      if (
        years.length > 1 &&
        !(
          years.length === 2 &&
          /\b(?:entre \d{4} y \d{4}|\d{4}\s*(?:-|–|a|hasta)\s*\d{4})\b/.test(
            quote,
          )
        )
      )
        return [];
      return [
        {
          id: "claim-" + c.id,
          description: "Fecha por revisar",
          type: "mención",
          year: Number(years[0]),
          place: null,
          personIds: c.personId ? [c.personId] : [],
          claimIds: [c.id],
          certainty: /\b(hacia|sobre|aproximadamente|alrededor)\b/.test(
            normalizeName(quote),
          )
            ? ("approximate" as const)
            : ("pending" as const),
        },
      ];
    });
    for (const event of [...item.events, ...dated]) {
      if (personId && !event.personIds.includes(personId)) continue;
      const citations: Citation[] = [];
      let certainty = event.certainty;
      let conflict = event.certainty === "contradictory";
      for (const id of new Set(event.claimIds)) {
        const claim = index.claims(item).get(id);
        if (!claim) continue;
        const segment =
          "segments" in item && "segmentId" in claim
            ? index.segments(item).get(claim.segmentId)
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
        people: event.personIds.flatMap((id) => names.get(id)?.name ?? []),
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
        entry.fact = fact;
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
