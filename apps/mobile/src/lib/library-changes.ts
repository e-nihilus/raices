import {
  coupleKey,
  coupleType,
  type Relationship,
  type Library,
  type Conversation,
} from "@raices/shared";
import type { LibraryIndex } from "./library-index";
import { markChanged } from "./library-sync";

export function withParticipant(
  previous: Library,
  index: LibraryIndex,
  id: string,
  personId: string,
  selected: boolean,
): Library {
  const item = index.conversations.get(id);
  if (item?.status !== "local" || (selected && !index.people.has(personId)))
    throw Error(
      "El recuerdo o los participantes han cambiado. Revisa la selección.",
    );
  const ids = new Set(item.participantIds);
  if (selected) ids.add(personId);
  else ids.delete(personId);
  if (ids.size > 200) throw Error("Puedes elegir hasta 200 participantes.");
  return {
    ...previous,
    conversations: previous.conversations.map((row) =>
      row.id === id ? { ...row, participantIds: [...ids] } : row,
    ),
  };
}

export function withCouple(
  previous: Library,
  relationship: Relationship,
): Library {
  const { fromId, toId } = relationship;
  const pair = coupleKey(fromId, toId);
  const links = previous.relationships ?? [];
  const replaced = links.filter(
    (r) => coupleType(r.type) && coupleKey(r.fromId, r.toId) === pair,
  );
  return {
    ...markChanged(
      previous,
      [...replaced, relationship].map((r) => r.id),
      "relationships",
    ),
    relationships: [
      ...links.filter((r) => !replaced.includes(r)),
      relationship,
    ],
  };
}

export function withProcessingChanges(snapshot: Library, result: Library) {
  const audio = result.conversations.filter(
    (c, i) => c !== snapshot.conversations[i],
  );
  const docs = (result.documents ?? []).filter(
    (d, i) => d !== snapshot.documents?.[i],
  );
  return markChanged(
    markChanged(
      result,
      audio.map((c) => c.id),
    ),
    docs.map((d) => d.id),
    "documents",
  );
}

export function withUpload(
  previous: Library,
  id: string,
  status: Conversation["status"],
): Library {
  return {
    ...markChanged(previous, [id]),
    conversations: previous.conversations.map((item) =>
      item.id === id ? { ...item, status, error: null } : item,
    ),
  };
}
