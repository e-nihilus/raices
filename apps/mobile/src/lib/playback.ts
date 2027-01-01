import type { Segment } from "@raices/shared";

export function playbackKey(user: string, id: string, turn?: number) {
  return (
    "origins-playback-v1/" +
    encodeURIComponent(user) +
    "/" +
    encodeURIComponent(id) +
    "/" +
    (turn ?? "mix")
  );
}

export function resumeTime(raw: string | null, duration: number) {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 && value < duration ? value : 0;
}

// Use the latest start in overlaps, returning to the earlier speaker if still active.
export function transcriptIndex(segments: readonly Segment[]) {
  const ordered = segments
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  const ends: number[] = [];
  ordered.forEach((s, i) => ends.push(Math.max(ends[i - 1] ?? 0, s.end)));
  return (time: number) => {
    let low = 0,
      high = ordered.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (ordered[mid].start <= time) low = mid + 1;
      else high = mid;
    }
    for (let i = low - 1; i >= 0 && ends[i] > time; i--)
      if (ordered[i].end > time) return ordered[i].id;
    return undefined;
  };
}
