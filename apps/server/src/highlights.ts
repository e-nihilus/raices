import type { Conversation, Segment } from "@raices/shared";

export type HighlightPick = { segmentId: string; title: string };

// Voice commands are excluded from the transcript. Anchor each mark to the
// preceding family speech, but never borrow an unrelated passage after a gap.
export function markedSegments(segments: Segment[], marks: number[]) {
  const anchors = new Map<number, Segment>();
  for (const time of marks) {
    const source = segments.findLast(
      (s) => s.start <= time && time - s.end <= 30,
    );
    if (source) anchors.set(time, source);
  }
  return anchors;
}

export function selectHighlights(
  segments: Segment[],
  marks: number[],
  picks: HighlightPick[] = [],
): NonNullable<Conversation["highlights"]> {
  const byId = new Map(segments.map((s) => [s.id, s]));
  const titles = new Map<string, string>();
  for (const pick of picks) {
    const source = byId.get(pick.segmentId);
    const title = pick.title.trim();
    if (
      source &&
      title.length >= 4 &&
      title.length <= 90 &&
      source.text.includes(title) &&
      !titles.has(source.id)
    )
      titles.set(source.id, title);
  }
  const anchors = markedSegments(segments, marks);
  const result: NonNullable<Conversation["highlights"]> = [];
  const used = new Set<string>();
  for (const time of marks) {
    const segment = anchors.get(time);
    if (!segment) {
      result.push({ start: time, title: "Momento marcado", marked: true });
      continue;
    }
    if (used.has(segment.id)) continue;
    used.add(segment.id);
    const text = segment.text.trim();
    const title =
      titles.get(segment.id) ??
      (text.length > 90 ? text.slice(0, 87).trimEnd() + "…" : text);
    result.push({
      start: segment.start,
      markedAt: time,
      title: title || "Momento marcado",
      marked: true,
    });
  }
  // Reserve every explicit mark, then fill the remaining places in AI rank order.
  for (const [id, title] of titles) {
    if (result.length >= 6) break;
    const segment = byId.get(id)!;
    if (
      used.has(id) ||
      result.some(
        (item) =>
          Math.abs(item.start - segment.start) < 12 || item.title === title,
      )
    )
      continue;
    result.push({ start: segment.start, title, marked: false });
  }
  return result.sort((a, b) => a.start - b.start);
}
