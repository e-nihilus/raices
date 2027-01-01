import { photo, type Library, type Piece } from "./index.ts";

// Use actual links to a profile, never a name match or an unconfirmed candidate.
export function linkedPeople(item: Piece) {
  const audio = "segments" in item;
  return [
    ...new Set([
      ...(item.media?.subjects ?? []),
      ...(audio ? (item.participantIds ?? []) : item.personIds),
      ...(audio ? (item.speakers ?? []) : []).flatMap((s) =>
        s.personId ? [s.personId] : [],
      ),
      ...item.claims.flatMap((c) => (c.personId ? [c.personId] : [])),
      ...item.events.flatMap((e) => e.personIds),
      ...(audio ? (item.evidenceLinks ?? []) : item.relationships).flatMap(
        (r) => [r.fromId, r.toId],
      ),
    ]),
  ];
}

export function bookKey(p: Piece) {
  return (
    ("segments" in p ? "story" : photo(p) ? "photo" : "document") + ":" + p.id
  );
}

export function bookPieces(data: Library) {
  return [...data.conversations, ...(data.documents ?? [])].filter(
    (p) =>
      p.status === "ready" &&
      p.media?.policy === "include" &&
      !("segments" in p && p.demo),
  );
}

export function personPieces(data: Library, id: string) {
  if (!data.people.some((p) => p.id === id)) return [];
  const year = (item: Piece) =>
    Math.min(
      Infinity,
      ...item.events.flatMap((e) =>
        e.year && e.personIds.includes(id) ? [e.year] : [],
      ),
    );
  return bookPieces(data)
    .filter((p) => linkedPeople(p).includes(id))
    .sort(
      (a, b) =>
        year(a) - year(b) ||
        a.createdAt.localeCompare(b.createdAt) ||
        bookKey(a).localeCompare(bookKey(b)),
    );
}

export type LifeChapter = {
  title: string;
  paragraphs: {
    text: string;
    citations: { source: number; quote: string }[];
  }[];
};
export type LifeStory = {
  chapters: LifeChapter[];
  keys: string[];
  stamp: string;
};
