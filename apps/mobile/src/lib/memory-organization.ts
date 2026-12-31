import type { Conversation, Library, Person } from "@raices/shared";
import { displayDate, timeline, type TimelineEntry } from "./timeline";
import type { libraryIndex } from "./library-index";

export type Order = "recorded" | "historical";
export type Group = "none" | "period" | "person";
export type Selection = {
  person: string;
  favoritesOnly: boolean;
  highlightsOnly: boolean;
};
export const unrestricted: Selection = {
  person: "",
  favoritesOnly: false,
  highlightsOnly: false,
};

export function moments(c: Conversation) {
  return c.highlights?.length
    ? c.highlights
    : c.bookmarks.map((start) => ({
        start,
        title: "Momento marcado",
        marked: true,
      }));
}

export function selectMemories(
  list: readonly Conversation[],
  selection: Selection,
  favorites: ReadonlySet<string>,
) {
  const { person, favoritesOnly, highlightsOnly } = selection;
  if (!person && !favoritesOnly && !highlightsOnly) return list;
  return list.filter(
    (c) =>
      (!person || c.participantIds?.includes(person)) &&
      (!favoritesOnly || favorites.has(c.id)) &&
      (!highlightsOnly || !!(c.highlights?.length || c.bookmarks.length)),
  );
}

export function interviewees(
  list: readonly Conversation[],
  people: ReadonlyMap<string, Person>,
) {
  const ids = new Set(list.flatMap((c) => c.participantIds ?? []));
  return [...ids]
    .flatMap((id) => people.get(id) ?? [])
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

// Reuse the timeline's cited dates, including ranges and disputed claims.
export function historicalDates(
  data: Library,
  index: ReturnType<typeof libraryIndex>,
) {
  const dates = new Map<string, TimelineEntry>();
  for (const entry of timeline(data, undefined, index)) {
    if (!entry.document && entry.year && !dates.has(entry.source))
      dates.set(entry.source, entry);
  }
  return dates;
}

function historyLabel(date?: TimelineEntry) {
  if (!date) return "Sin fecha histórica";
  const caution =
    date.conflict || date.alternatives.length
      ? " · En disputa"
      : date.certainty === "pending"
        ? " · Por revisar"
        : "";
  return displayDate(date) + caution;
}

type Row = {
  key: string;
  memory: Conversation;
  heading?: string;
  date?: string;
};
export function organize(
  list: readonly Conversation[],
  group: Group,
  people: ReadonlyMap<string, Person>,
  person: string,
  dates?: ReadonlyMap<string, TimelineEntry>,
): Row[] {
  const sections = new Map<string, { label: string; rows: Row[] }>();
  const ordered = list.map((memory) => ({
    memory,
    recorded: Date.parse(memory.createdAt),
    date: dates?.get(memory.id),
  }));
  ordered.sort(
    (a, b) =>
      (a.date?.year ?? Infinity) - (b.date?.year ?? Infinity) ||
      (a.date?.month ?? 13) - (b.date?.month ?? 13) ||
      (a.date?.day ?? 32) - (b.date?.day ?? 32) ||
      b.recorded - a.recorded,
  );
  for (const { memory, date, recorded } of ordered) {
    const add = (id: string, label: string) => {
      let section = sections.get(id);
      if (!section) {
        section = { label, rows: [] };
        sections.set(id, section);
      }
      section.rows.push({
        key: JSON.stringify([id, memory.id]),
        memory,
        date: dates ? historyLabel(date) : undefined,
        heading: section.rows.length ? undefined : label,
      });
    };
    if (group === "person") {
      const ids = new Set(
        (memory.participantIds ?? []).filter(
          (id) => people.has(id) && (!person || person === id),
        ),
      );
      if (!ids.size) add("", "Sin participante identificado");
      for (const id of ids) add(id, people.get(id)!.name);
    } else if (group === "period") {
      const label = dates
        ? date?.year
          ? "Década de " + Math.floor(date.year / 10) * 10
          : "Sin fecha histórica"
        : new Date(recorded).toLocaleDateString("es-ES", {
            month: "long",
            year: "numeric",
          });
      add(label, label);
    } else add("", "");
  }
  const entries = [...sections.values()];
  if (group === "person")
    entries.sort((a, b) => a.label.localeCompare(b.label, "es"));
  return entries.flatMap((section) => section.rows);
}
