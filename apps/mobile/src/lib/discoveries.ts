import { type Conversation, type Library, type Person } from "@raices/shared";
import { mentionedPeople, openDoubts } from "./saved-memory";

type Totals = {
  stories: number;
  seconds: number;
  unknown: number;
  people: number;
  doubts: number;
};
type Receipt = { before: Totals; newPeople?: string[] };
type Snapshot = Library & {
  syncedAt?: string;
  discoveries?: Record<string, Receipt>;
};

function retained(c: Conversation) {
  if (c.audioAvailable === false || (c.status === "local" && !c.audioUri))
    return 0;
  return Number.isFinite(c.duration) && c.duration > 0 ? c.duration : null;
}
export function discoveryTotals(data: Library): Totals {
  const rows = new Map(data.conversations.map((c) => [c.id, c]));
  const totals = {
    stories: 0,
    seconds: 0,
    unknown: 0,
    people: new Set(data.people.map((p) => p.id)).size,
    doubts: 0,
  };
  for (const c of rows.values()) {
    if (c.demo) continue;
    totals.stories++;
    const duration = retained(c);
    if (duration === null) totals.unknown++;
    else totals.seconds += duration;
    totals.doubts += openDoubts(c).length;
  }
  return totals;
}

// Keep the baseline in the same durable account snapshot as the recording.
// A fresh device cannot infer which of its existing records were new.
export function trackDiscoveries(previous: Snapshot, next: Snapshot): Snapshot {
  const prior = previous.discoveries;
  if (previous.conversations === next.conversations)
    return prior && prior !== next.discoveries
      ? { ...next, discoveries: prior }
      : next;
  const existing = new Set(previous.conversations.map((c) => c.id));
  const receipts = new Map<string, Receipt>();
  let before: Totals | undefined;
  let known: Set<string> | undefined;
  let visible: Map<string, Person> | undefined;
  for (const c of next.conversations) {
    if (c.demo || receipts.has(c.id)) continue;
    let entry = prior && Object.hasOwn(prior, c.id) ? prior[c.id] : undefined;
    if (
      !entry &&
      !existing.has(c.id) &&
      (c.status === "local" || previous.syncedAt)
    ) {
      before ??= discoveryTotals(previous);
      entry = { before };
    }
    if (!entry) continue;
    // Resolve new identities only on the first completed sync. Retries often
    // regenerate segment, claim and event IDs for the very same recording.
    if (
      !entry.newPeople &&
      c.status === "ready" &&
      next.syncedAt !== previous.syncedAt
    ) {
      known ??= new Set(previous.people.map((p) => p.id));
      visible ??= new Map(next.people.map((p) => [p.id, p]));
      const newPeople = mentionedPeople(c, visible)
        .filter((p) => !known!.has(p.id))
        .map((p) => p.id);
      for (const id of newPeople) known.add(id);
      entry = { ...entry, newPeople };
    }
    receipts.set(c.id, entry);
  }
  if (!receipts.size && !prior) return next;
  return {
    ...next,
    discoveries: receipts.size ? Object.fromEntries(receipts) : undefined,
  };
}

export function discoveries(
  data: Snapshot,
  c: Conversation,
  people: ReadonlyMap<string, Person>,
) {
  const receipt = data.discoveries?.[c.id];
  const ids = new Set(receipt?.newPeople);
  const ready = c.status === "ready";
  const mentions = ready ? mentionedPeople(c, people) : [];
  const added = mentions.filter((p) => ids.has(p.id));
  const doubts = openDoubts(c);
  const seconds = retained(c);
  const before = receipt?.before;
  const after = before && {
    stories: before.stories + 1,
    seconds: before.seconds + (seconds ?? 0),
    unknown: before.unknown + Number(seconds === null),
    people: before.people + added.length,
    doubts: before.doubts + doubts.length,
  };
  return { before, after, added, mentions, doubts, seconds, ready };
}

export function minutes(seconds: number) {
  const whole = Math.floor(seconds);
  return whole === 0 && seconds > 0
    ? "Menos de 1 s"
    : Math.floor(whole / 60) +
        " min" +
        (whole % 60 ? " " + (whole % 60) + " s" : "");
}
