import { linkedPeople } from "@raices/shared";
import type { Conversation, Library, Person } from "@raices/shared";
import { activity, type Group, type Job } from "./activity";
import { searchText } from "./memory-filters";
import { moments, type Selection } from "./memory-organization";

export const types = {
  all: "Todos",
  audio: "Audios",
  document: "Documentos",
  photo: "Fotos",
  video: "Vídeos",
  object: "Objetos",
};
export type Kind = keyof typeof types;

export function contentType(item: Job): Exclude<Kind, "all"> {
  if ("segments" in item) return "audio";
  if (item.kind === "Objeto familiar") return "object";
  if (item.mimeType.startsWith("video/") || item.kind === "Vídeo")
    return "video";
  if (item.kind === "Fotografía antigua") return "photo";
  // An image of a letter or certificate is still a document.
  return "document";
}

export function collection(
  data: Library,
  uploading: ReadonlySet<string>,
  demo = false,
) {
  const groups = activity(data, uploading, demo);
  return Object.values(groups)
    .flat()
    .map((row) => {
      const item = row.item;
      const audio = "segments" in item;
      const participantIds = linkedPeople(item);
      return {
        ...row,
        id: audio ? item.id : row.key,
        kind: contentType(item),
        createdAt: item.createdAt,
        title: item.title,
        participantIds,
        approximateDate: audio ? undefined : item.approximateDate,
      };
    });
}
export type Entry = ReturnType<typeof collection>[number];

export function filterCollection(
  entries: Entry[],
  kind: Kind,
  status: Group | "all",
  query: string,
  selection: Selection,
  favorites: ReadonlySet<string>,
  people: ReadonlyMap<string, Person>,
  matchesMemory: (c: Conversation, term: string) => boolean,
) {
  const term = searchText(query).trim();
  const typed = entries.filter((e) => kind === "all" || e.kind === kind);
  const counts = {
    all: typed.length,
    failed: 0,
    active: 0,
    pending: 0,
    done: 0,
  };
  for (const e of typed) counts[e.group]++;
  const filter = status !== "all" && !counts[status] ? "all" : status;
  const list = typed.filter((e) => {
    const item = e.item;
    if (filter !== "all" && filter !== e.group) return false;
    if (selection.person && !e.participantIds.includes(selection.person))
      return false;
    if (selection.favoritesOnly && !favorites.has(e.id)) return false;
    if (
      selection.highlightsOnly &&
      (!("segments" in item) || !moments(item).length)
    )
      return false;
    if (!term) return true;
    if (
      "segments" in item
        ? matchesMemory(item, term)
        : [
            item.title,
            item.fileName,
            item.author,
            item.kind,
            item.approximateDate,
            item.summary,
            item.text,
          ].some((v) => v && searchText(v).includes(term))
    )
      return true;
    return (
      item.media?.tags.some((t) => searchText(t).includes(term)) ||
      item.events.some((ev) => searchText(ev.place ?? "").includes(term)) ||
      e.participantIds.some((id) => {
        const p = people.get(id);
        return (
          p && [p.name, ...p.aliases].some((n) => searchText(n).includes(term))
        );
      })
    );
  });
  return { list, counts, filter };
}
