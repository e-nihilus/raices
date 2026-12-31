import { libraryIndex } from "./library-index";
import {
  normalizeName,
  type Library,
  type Conversation,
  type FamilyDocument,
  type Person,
} from "@raices/shared";
import { effectiveVoice, voiceMap } from "./speaker-review";

export const roleNames = {
  narrator: "Narrador",
  mentioned: "Persona mencionada",
  subject: "Protagonista",
  related: "Relación indirecta",
};
type Role = keyof typeof roleNames;
type Item = Conversation | FamilyDocument;
const words = (s: string) =>
  " " +
  normalizeName(s)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim() +
  " ";

// Only use unambiguous full names for extra literal mentions. Never resolve a
// short name or transfer the rest of a relative's sources to this profile.
export function personArchive(data: Library, person: Person, index=libraryIndex(data)) {
  const id = person.id;
  const audioLinks = index.linksFor(id).filter(r=>!r.sourceDocumentId);
  const all = [
    ...data.people,
    ...data.conversations.flatMap((c) => c.pendingPeople ?? []),
    ...(data.documents ?? []).flatMap((d) => d.people ?? []),
  ];
  const names = [person.name, ...person.aliases]
    .map(words)
    .filter(
      (n) =>
        n.trim().includes(" ") &&
        !all.some(
          (p) =>
            p.id !== id &&
            [p.name, ...p.aliases].some((alias) => words(alias) === n),
        ),
    );
  const mentions = (s: string) =>
    names.length > 0 && names.some((n) => words(s).includes(n));
  function source(item: Item) {
    const audio = "segments" in item;
    const roles = new Set<Role>();
    const voice = audio ? voiceMap(item) : new Map<string, string>();
    const segments = audio
      ? item.segments.filter(
          (s) =>
            effectiveVoice(s, voice) === id ||
            mentions(s.text) ||
            mentions(s.originalText ?? ""),
        )
      : [];
    const narrated = new Set(
      segments.filter((s) => effectiveVoice(s, voice) === id).map((s) => s.id),
    );
    if (narrated.size) roles.add("narrator");
    if (
      segments.some(
        (s) => mentions(s.text) || mentions(s.originalText ?? ""),
      ) ||
      (!audio &&
        (item.personIds.includes(id) ||
          mentions(item.text) ||
          mentions(item.originalText ?? "")))
    )
      roles.add("mentioned");
    const links = audio
      ? [
          ...(item.evidenceLinks ?? []),
          ...(item.pendingLinks ?? []),
          ...audioLinks,
        ]
      : item.relationships;
    const related = new Set(
      links
        .filter((r) => r.fromId === id || r.toId === id)
        .map((r) => r.claimId),
    );
    const ownEvents = item.events.filter((e) => e.personIds.includes(id));
    const citations = new Set(ownEvents.flatMap((e) => e.claimIds));
    const claims = item.claims.flatMap((claim) => {
      const tags = new Set<Role>();
      if ("segmentId" in claim && narrated.has(claim.segmentId))
        tags.add("narrator");
      if (
        claim.personId === id ||
        mentions(claim.quote) ||
        mentions(claim.originalQuote ?? "")
      )
        tags.add("mentioned");
      if (citations.has(claim.id)) tags.add("subject");
      if (related.has(claim.id) && claim.personId !== id) tags.add("related");
      if (!tags.size) return [];
      for (const tag of tags) roles.add(tag);
      return [{ claim, tags: [...tags] }];
    });
    const events = item.events.flatMap((event) => {
      const direct = event.personIds.includes(id);
      const citation = claims.find(
        ({ claim, tags }) =>
          event.claimIds.includes(claim.id) &&
          tags.some((t) => t !== "narrator"),
      );
      if (!direct && !citation) return [];
      const role: Role = direct ? "subject" : "related";
      roles.add(role);
      return [{ event, role, citation: citation?.claim }];
    });
    return { item, claims, segments, events, roles: [...roles] };
  }
  return [...data.conversations, ...(data.documents ?? [])]
    .filter(item=>item.media?.policy!=="exclude")
    .map(source)
    .filter((s) => s.roles.length);
}
