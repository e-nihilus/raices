import { moments } from "./chapters";
import type { Conversation, Library, Person } from "@raices/shared";
import { displayDate, timeline, type TimelineEntry } from "./timeline";
import type { libraryIndex } from "./library-index";

export { moments };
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
      (!highlightsOnly || moments(c).length > 0),
  );
}

export function interviewees(
  list: readonly Pick<Conversation, "participantIds">[],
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
    const key = entry.document ? "document:" + entry.source : entry.source;
    if (entry.year && !dates.has(key)) dates.set(key, entry);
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

type Row<T> = {
  key: string;
  memory: T;
  heading?: string;
  date?: string;
};
export function organize<
  T extends Pick<Conversation, "id" | "participantIds" | "createdAt"> & {
    approximateDate?: string;
  },
>(
  list: readonly T[],
  group: Group,
  people: ReadonlyMap<string, Person>,
  person: string,
  dates?: ReadonlyMap<string, TimelineEntry>,
): Row<T>[] {
  const sections = new Map<string, { label: string; rows: Row<T>[] }>();
  const ordered = list.map((memory) => ({
    memory,
    recorded: Date.parse(memory.createdAt),
    date: dates?.get(memory.id),
    approximateYear:
      dates && memory.approximateDate?.match(/\b[12]\d{3}\b/)?.[0],
  }));
  ordered.sort(
    (a, b) =>
      (a.date?.year ?? (Number(a.approximateYear) || Infinity)) -
        (b.date?.year ?? (Number(b.approximateYear) || Infinity)) ||
      (a.date?.month ?? 13) - (b.date?.month ?? 13) ||
      (a.date?.day ?? 32) - (b.date?.day ?? 32) ||
      b.recorded - a.recorded,
  );
  for (const { memory, date, recorded, approximateYear } of ordered) {
    const add = (id: string, label: string) => {
      let section = sections.get(id);
      if (!section) {
        section = { label, rows: [] };
        sections.set(id, section);
      }
      section.rows.push({
        key: JSON.stringify([id, memory.id]),
        memory,
        date: dates
          ? !date && memory.approximateDate
            ? "Fecha aproximada · " + memory.approximateDate
            : historyLabel(date)
          : undefined,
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
      const year = date?.year ?? Number(approximateYear);
      const label = dates
        ? year
          ? "Década de " + Math.floor(year / 10) * 10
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
