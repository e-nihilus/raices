import {
  normalizeName,
  overlapsAssistant,
  type Conversation,
  type Segment,
} from "@raices/shared";

type Moment = NonNullable<Conversation["highlights"]>[number];
export type Chapter = Moment & {
  key: string;
  end: number;
  topic?: string;
  highlight: boolean;
};
const topics: [string, RegExp][] = [
  [
    "Estudios",
    /\b(escuela|colegio|instituto|universidad|estudi\w*|maestr[oa]s?)\b/,
  ],
  ["Trabajo", /\b(trabaj\w*|oficio|fabrica|empleo|jubil\w*|taller)\b/],
  [
    "Viajes y mudanzas",
    /\b(viaj\w*|emigr\w*|mudanza|mudamos|mude|traslad\w*)\b/,
  ],
  ["Celebraciones", /\b(boda|fiestas?|cumpleanos|navidad|celebr\w*)\b/],
  [
    "Infancia",
    /\b(infancia|ninez|de nin[oa]|de pequen[oa]|cuando era nin[oa])\b/,
  ],
  [
    "Familia",
    /\b(herman[oa]s?|abuel[oa]s?|padres?|madre|hij[oa]s?|familia|naci\w*)\b/,
  ],
];
function topicOf(text: string) {
  const normalized = normalizeName(text);
  return topics.find(([, pattern]) => pattern.test(normalized))?.[0];
}
function validStart(c: Conversation, start: number) {
  return (
    Number.isFinite(start) &&
    start >= 0 &&
    // Encoded MP3 padding can add a few milliseconds past the last second.
    (!c.duration || c.duration - start >= 0.1) &&
    !overlapsAssistant({ start, end: start }, c.assistantRanges ?? [])
  );
}

// Preserve server anchors (a spoken mark may point back to the start of
// the preceding sentence). Old recordings sometimes only have bookmarks.
export function moments(c: Conversation): Moment[] {
  const safe = (c.highlights ?? []).filter(
    (m) =>
      validStart(c, m.start) &&
      (m.markedAt === undefined || validStart(c, m.markedAt)),
  );
  if (safe.some((m) => m.marked) || !c.bookmarks.length) return safe;
  const marks = new Set(c.bookmarks.filter((start) => validStart(c, start)));
  if (!marks.size) return safe;
  return [
    ...safe.filter((m) => !marks.has(m.start)),
    ...[...marks].map((start) => ({
      start,
      title: "Momento marcado",
      marked: true,
    })),
  ].sort((a, b) => a.start - b.start);
}

export function chapterKey(m: Moment) {
  return JSON.stringify([m.start, m.marked, m.title]);
}

function safeSegment(s: Segment, c: Conversation) {
  return (
    Number.isFinite(s.start) &&
    Number.isFinite(s.end) &&
    s.start >= 0 &&
    s.start < c.duration &&
    s.end > s.start &&
    !!s.text.trim() &&
    !overlapsAssistant(s, c.assistantRanges ?? [])
  );
}

export function chapters(c: Conversation): Chapter[] {
  if (!Number.isFinite(c.duration) || c.duration <= 0) return [];
  const excluded = [
    ...(c.assistantRanges ?? []),
    ...c.segments
      .filter((s) =>
        /^(assistant|asistente)( del sistema)?$/i.test(s.speaker?.trim() ?? ""),
      )
      .map((s) => ({ kind: "answer" as const, start: s.start, end: s.end })),
  ];
  const source = { ...c, assistantRanges: excluded };
  const speech =
    c.status === "ready"
      ? c.segments
          .filter((s) => safeSegment(s, source))
          .sort((a, b) => a.start - b.start)
      : [];
  const byStart = new Map(speech.map((s) => [s.start, s]));
  const rows = new Map<number, Chapter>();
  const add = (m: Moment, highlight: boolean, topic?: string) => {
    const old = rows.get(m.start);
    if (old && (!m.marked || old.marked)) return;
    rows.set(m.start, {
      ...m,
      topic,
      highlight,
      key: chapterKey(m),
      end: c.duration,
    });
  };
  for (const m of moments(source)) {
    const segment = byStart.get(m.start);
    if (!m.marked && !segment) continue;
    if (!segment && m.title !== "Momento marcado") continue;
    if (
      segment &&
      !segment.text.includes(m.title.replace(/…$/, "")) &&
      !m.marked
    )
      continue;
    add(m, true, segment && topicOf(segment.text));
  }
  const anchors = [...rows.keys()].sort((a, b) => a - b);
  let cursor = 0,
    last = -Infinity,
    previousEnd = 0;
  let current: string | undefined;
  for (const s of speech) {
    while (cursor < anchors.length && anchors[cursor] <= s.start) {
      last = anchors[cursor++];
      current = rows.get(last)?.topic;
    }
    const topic = topicOf(s.text);
    const elapsed = s.start - last;
    const newTopic = topic && topic !== current && elapsed >= 20;
    const gap = s.start - previousEnd >= 30;
    const afterAssistant = excluded.some(
      (r) => r.start >= previousEnd && r.end < s.start,
    );
    if (
      (elapsed >= 12 || afterAssistant) &&
      (anchors[cursor] ?? Infinity) - s.start >= 12 &&
      (newTopic || gap || afterAssistant || elapsed >= 120)
    ) {
      const text = s.text.trim().replace(/\s+/g, " ");
      add(
        {
          start: s.start,
          title: text.length > 90 ? text.slice(0, 87).trimEnd() + "…" : text,
          marked: false,
        },
        false,
        topic,
      );
      current = topic;
      last = s.start;
    }
    previousEnd = Math.max(previousEnd, s.end);
  }
  const ordered = [...rows.values()].sort((a, b) => a.start - b.start);
  for (const [i, row] of ordered.entries()) {
    row.end = ordered[i + 1]?.start ?? c.duration;
    for (const r of excluded)
      if (r.start > row.start) row.end = Math.min(row.end, r.start);
  }
  return ordered;
}

export type ChapterTitles = Record<string, string>;
export function readTitles(raw: string | null): ChapterTitles {
  const data = JSON.parse(raw ?? "{}");
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    Object.values(data).some(
      (t) => typeof t !== "string" || !t.trim() || t.length > 90,
    )
  )
    throw Error("Títulos no válidos");
  return data;
}
