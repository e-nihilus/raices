import { audioReview } from "./audio-review";
import {
  currentDecision,
  versionKey,
  type Decision,
} from "./date-decisions.ts";
import {
  conflictingDates,
  type Library,
  type FamilyGraph,
} from "@raices/shared";
import { effectiveVoice, voiceMap } from "./speaker-review.ts";

export const categories = {
  conflict: "Contradicción",
  duplicate: "Posible duplicado",
  relationship: "Parentesco",
  document: "Documento",
  voice: "Voz",
  fact: "Dato",
};
type Category = keyof typeof categories;
const order = Object.keys(categories);
export type ReviewSource =
  | { kind: "memory"; id: string; segment?: string; people?: boolean }
  | { kind: "document"; id: string; citation?: string }
  | { kind: "person"; id: string; candidate: string };
export type Task = {
  key: string;
  category: Category;
  title: string;
  people: string[];
  sources: { label: string; target: ReviewSource }[];
  state: "pending" | "later" | "done";
  claim?: string;
  reason?: string;
  comparison?: { personId: string; fact: string; status?: string };
};
const key = (...parts: string[]) => JSON.stringify(parts);

export function reviewInbox(
  data: Library,
  deferred: ReadonlySet<string>,
  decisions: readonly Decision[] = [],
) {
  const tasks = new Map<string, Task>();
  function add(task: Task) {
    if (!tasks.has(task.key)) tasks.set(task.key, task);
  }
  const people = new Map(data.people.map((p) => [p.id, p]));
  for (const p of data.people) {
    const choices = p.matches?.map((m) => m.id) ?? p.candidateIds;
    for (const id of choices) {
      const other = people.get(id);
      if (!other || p.id === id) continue;
      add({
        key: key("pair", ...[p.id, id].sort()),
        category: "duplicate",
        title: "¿" + p.name + " y " + other.name + " son la misma persona?",
        people: [p.id, id],
        state: "pending",
        sources: [
          {
            label: p.name,
            target: { kind: "person", id: p.id, candidate: id },
          },
          {
            label: other.name,
            target: { kind: "person", id, candidate: p.id },
          },
        ],
      });
    }
  }
  const dates = new Map<string, Set<Task>>();
  for (const group of conflictingDates(data)) {
    const versions = group.versions;
    const decision = currentDecision(group, decisions);
    const chosen = versions.find((v) => versionKey(v) === decision?.reference);
    const task: Task = {
      key: key("dates", group.personId, group.fact),
      comparison: {
        personId: group.personId,
        fact: group.fact,
        status: chosen
          ? "Referencia · " + chosen.year + " · " + chosen.title
          : decision
            ? "Duda abierta"
            : undefined,
      },
      category: "conflict",
      title:
        group.fact +
        " de " +
        group.name +
        " · " +
        [...new Set(versions.map((v) => v.year))]
          .sort((a, b) => a - b)
          .join(" / "),
      people: [group.personId],
      state: chosen ? "done" : "pending",
      sources: [],
    };
    for (const v of versions) {
      const id = key(v.document ? "document" : "memory", v.source, v.claim);
      const matches = dates.get(id) ?? new Set<Task>();
      matches.add(task);
      dates.set(id, matches);
    }
  }
  const docs = new Map(data.documents?.map((d) => [d.id, d]));
  // Each document lists all the other files with the same digest.
  const compared = new Set<string>();
  for (const item of [...data.conversations, ...docs.values()]) {
    const audio = "segments" in item;
    const review = audio ? audioReview(item) : undefined;
    const source: ReviewSource = audio
      ? { kind: "memory", id: item.id }
      : { kind: "document", id: item.id };
    const links = audio
      ? [...(item.evidenceLinks ?? []), ...(item.pendingLinks ?? [])]
      : item.relationships;
    const endpoints = new Map<string, string[]>();
    for (const link of links) {
      const ids = endpoints.get(link.claimId) ?? [];
      ids.push(link.fromId, link.toId);
      endpoints.set(link.claimId, ids);
    }
    const blocked = new Set(
      audio ? item.pendingLinks?.map((l) => l.claimId) : [],
    );
    const conflicts = new Set(
      item.events
        .filter((e) => e.certainty === "contradictory")
        .flatMap((e) => e.claimIds),
    );
    for (const e of item.events)
      for (const id of e.claimIds) {
        const ids = endpoints.get(id) ?? [];
        endpoints.set(id, ids.concat(e.personIds));
      }
    const related = new Set(links.map((l) => l.claimId));
    for (const c of item.claims) {
      const id = key(source.kind, item.id, c.id);
      const ids = [
        ...new Set([
          ...(c.personId ? [c.personId] : []),
          ...(endpoints.get(c.id) ?? []),
        ]),
      ];
      const target: ReviewSource =
        "segmentId" in c
          ? { kind: "memory", id: item.id, segment: c.segmentId }
          : { kind: "document", id: item.id, citation: c.id };
      const matches = dates.get(id);
      if (matches) {
        for (const date of matches) {
          date.sources.push({ label: item.title, target });
          add(date);
        }
        continue;
      }
      const conflict =
        conflicts.has(c.id) ||
        c.certainty === "contradictory" ||
        c.evidence?.review === "contradictory";
      const issue =
        ("blockReason" in c && c.blockReason) ||
        ("reviewReason" in c && c.reviewReason);
      const reason = review?.reasons.get(c.id);
      if (
        audio &&
        c.certainty !== "confirmed" &&
        !reason &&
        !conflict &&
        !deferred.has(c.id)
      )
        continue;
      const done =
        c.certainty === "confirmed" &&
        !conflict &&
        !blocked.has(c.id) &&
        !issue;
      add({
        key: id,
        category: conflict
          ? "conflict"
          : related.has(c.id)
            ? "relationship"
            : audio
              ? "fact"
              : "document",
        title: c.statement,
        ...(reason && { reason }),
        people: ids,
        sources: [{ label: item.title, target }],
        state: done
          ? "done"
          : audio && deferred.has(c.id)
            ? "later"
            : "pending",
        claim: audio && c.certainty !== "confirmed" ? c.id : undefined,
      });
    }

    if (audio) {
      const map = voiceMap(item);
      for (const s of item.segments) {
        const separate = s.voiceOverride && !s.voiceOverride.inherit;
        const label = separate ? s.id : s.speaker;
        if (!label) continue;
        const person = effectiveVoice(s, map);
        if (!person && item.claims.length && !review?.voiceSegments.has(s.id))
          continue;
        add({
          key: key("voice", item.id, separate ? "segment" : "speaker", label),
          category: "voice",
          title:
            (s.speaker || "Fragmento") +
            " · " +
            (person
              ? (people.get(person)?.name ?? "Identificada")
              : "Sin identificar"),
          people: person ? [person] : (item.participantIds ?? []),
          state: person ? "done" : "pending",
          sources: [
            {
              label: item.title,
              target: { kind: "memory", id: item.id, segment: s.id },
            },
            ...(!separate && !person
              ? [
                  {
                    label: "Identificar voz",
                    target: {
                      kind: "memory" as const,
                      id: item.id,
                      people: true,
                    },
                  },
                ]
              : []),
          ],
        });
      }
      for (const p of item.pendingPeople ?? []) {
        const candidates = p.matches?.map((m) => m.id) ?? p.candidateIds;
        add({
          key: key("identity", p.id),
          category: candidates.length ? "duplicate" : "relationship",
          title: "Identificar a " + p.name,
          people: [p.id, ...candidates],
          state: "pending",
          sources: [
            {
              label: item.title,
              target: { kind: "memory", id: item.id, people: true },
            },
          ],
        });
      }
    } else {
      if (!compared.has(item.id) && item.identicalFiles?.length) {
        const copies = [...new Set([item.id, ...item.identicalFiles])].flatMap(
          (id) => docs.get(id) ?? [],
        );
        for (const doc of copies) compared.add(doc.id);
        if (copies.length > 1)
          add({
            key: key("files", ...copies.map((d) => d.id).sort()),
            category: "duplicate",
            title: "Archivos idénticos",
            people: copies.flatMap((d) => d.personIds),
            state: "pending",
            sources: copies.map((d) => ({
              label: d.title,
              target: { kind: "document", id: d.id },
            })),
          });
      }
      const possible =
        item.people?.filter((p) => !people.has(p.id) && p.matches?.length) ??
        [];
      const pending =
        item.detections?.filter((d) => d.decision === "pending") ?? [];
      if (
        item.status === "failed" ||
        pending.length ||
        possible.length ||
        item.exclusions?.length
      ) {
        add({
          key: key("issue", item.id),
          category: possible.length ? "duplicate" : "document",
          title:
            item.status === "failed"
              ? "No se pudo leer el documento"
              : [
                  possible.length
                    ? "Personas con posibles coincidencias"
                    : pending.length && "Personas sin identificar",
                  item.exclusions?.length && "Datos excluidos",
                ]
                  .filter(Boolean)
                  .join(" · "),
          people: [
            ...item.personIds,
            ...possible.flatMap((p) => p.matches?.map((m) => m.id) ?? []),
          ],
          state: "pending",
          sources: [{ label: item.title, target: source }],
        });
      }
    }
  }
  return [...tasks.values()].sort(
    (a, b) => order.indexOf(a.category) - order.indexOf(b.category),
  );
}

export function reviewScope(
  graph: FamilyGraph,
  person: string,
  branch: boolean,
) {
  const ids = new Set([person]);
  if (branch) {
    const children = new Map<string, string[]>();
    for (const [child, parents] of graph.parentsByChild)
      for (const parent of parents) {
        const list = children.get(parent) ?? [];
        list.push(child);
        children.set(parent, list);
      }
    for (const id of ids)
      for (const child of children.get(id) ?? []) ids.add(child);
  }
  return ids;
}
