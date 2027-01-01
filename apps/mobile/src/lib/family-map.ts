import { normalizeName, photo, type Library } from "@raices/shared";
import { z } from "zod";
import { timeline, displayDate } from "./timeline";
import { libraryIndex } from "./library-index";
import rawCities from "../../assets/atlas/cities.json";

export type City = { id: number; label: string; x: number; y: number };
const cities = new Map<number, City>();
const names = new Map<number, string>();
for (const [id, label, x, y] of rawCities as [
  number,
  string,
  number,
  number,
][]) {
  cities.set(id, { id, label, x, y });
  names.set(id, normalizeName(label.split(" · ")[0]));
}
export function findCities(query: string) {
  const key = normalizeName(query);
  if (key.length < 2) return [];
  const exact: City[] = [],
    partial: City[] = [];
  for (const [id, name] of names) {
    if (name === key) exact.push(cities.get(id)!);
    else if (name.startsWith(key)) partial.push(cities.get(id)!);
  }
  return [...exact, ...partial].sort(
    (a, b) =>
      names.get(a.id)!.length - names.get(b.id)!.length ||
      a.label.localeCompare(b.label, "es"),
  );
}

export const kinds = {
  birth: "Nacimiento",
  home: "Residencia",
  move: "Migración",
  event: "Otro hecho",
  story: "Historia",
  photo: "Fotografía",
};
export type Kind = keyof typeof kinds;
export function eventKind(type: string): Kind {
  const key = normalizeName(type);
  if (/^(birth|nacimiento|nacio)$/.test(key)) return "birth";
  if (/residen|domicilio|vivio|vivienda|lived|living/.test(key)) return "home";
  if (/migra|mudan|traslad|move|se mudo|relocat|exili/.test(key)) return "move";
  return "event";
}
export type MapItem = {
  key: string;
  kind: Kind;
  date: string;
  source: string;
  document: boolean;
  title: string;
  hint?: string;
  segment?: string;
  citation?: string;
  uncertain?: boolean;
  people?: string[];
};
export function mapItems(
  data: Library,
  personId?: string,
  index = libraryIndex(data),
) {
  if (personId && !index.people.has(personId)) return [];
  const included = (
    item:
      | Library["conversations"][number]
      | NonNullable<Library["documents"]>[number],
  ) =>
    item.status === "ready" &&
    item.media?.policy === "include" &&
    (!personId || item.media.subjects.includes(personId));
  const visible = {
    ...data,
    conversations: data.conversations.filter((c) => !c.demo && included(c)),
    documents: data.documents?.filter(included),
  };
  const items: MapItem[] = [];
  for (const e of timeline(visible, personId, index)) {
    const source = e.document
      ? index.documents.get(e.source)
      : index.conversations.get(e.source);
    const event = source?.events.find((v) => v.id === e.id);
    if (!event) continue;
    const c = e.citations[0];
    items.push({
      key: JSON.stringify([e.document ? "document" : "audio", e.source, e.id]),
      kind: eventKind(event.type),
      date: displayDate(e),
      source: e.source,
      document: e.document,
      title: e.title,
      hint: e.place?.trim(),
      people: e.people,
      segment: c.segment,
      citation: c.id,
      uncertain:
        e.conflict ||
        !!e.alternatives.length ||
        e.certainty !== "confirmed" ||
        c.revised,
    });
  }
  for (const source of [
    ...visible.conversations,
    ...(visible.documents ?? []),
  ]) {
    const document = !("segments" in source);
    if (document && !photo(source)) continue;
    const kind = document ? "photo" : "story";
    items.push({
      key: JSON.stringify([kind, source.id]),
      kind,
      date:
        document && source.approximateDate
          ? "Fecha aproximada · " + source.approximateDate
          : "",
      source: source.id,
      document,
      title: source.title,
    });
  }
  return items;
}
const point = z
  .object({ city: z.number().int(), origin: z.number().int().optional() })
  .strict();
export type Placement = z.infer<typeof point>;
export function parseMap(raw: string | null) {
  return z.record(z.string(), point).parse(JSON.parse(raw ?? "{}"));
}
export function locate(item: MapItem, placement?: Placement) {
  if (!placement) return;
  const city = cities.get(placement.city);
  const origin =
    placement.origin != null ? cities.get(placement.origin) : undefined;
  if (
    !city ||
    (placement.origin != null &&
      (!origin || origin === city || item.kind !== "move"))
  )
    return;
  return { city, origin };
}
