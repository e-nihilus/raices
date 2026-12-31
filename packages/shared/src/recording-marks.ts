import { z } from "zod";
import type { Segment } from "./index.ts";

export const noteTextLimit = 200;
export const noteCountLimit = 100;
export const recordingNotesSchema = z
  .array(
    z
      .object({
        at: z.number().nonnegative(),
        text: z.string().trim().min(1).max(noteTextLimit),
      })
      .strict(),
  )
  .max(noteCountLimit);
export type RecordingNote = z.infer<typeof recordingNotesSchema>[number];

const times = z.array(z.number().nonnegative()).max(100);
const range = z
  .object({
    kind: z.enum(["question", "answer"]),
    start: z.number().min(0).max(14400),
    end: z.number().min(0).max(14402),
  })
  .strict()
  .refine((r) => r.end >= r.start);
export type AssistantRange = z.infer<typeof range>;

// Older clients and recordings use the original array. Keep marks and exclusions
// atomic so a server that only accepts arrays rejects an unprotected upload.
const schema = z.union([
  times,
  z
    .object({
      version: z.literal(1),
      bookmarks: times,
      assistantRanges: z.array(range).max(500),
      recordingNotes: recordingNotesSchema.optional(),
    })
    .strict(),
]);
export function readMarks(raw: string, duration?: number) {
  const value = schema.parse(JSON.parse(raw));
  if (Array.isArray(value))
    return { bookmarks: value, assistantRanges: undefined };
  if (duration !== undefined && value.recordingNotes?.length)
    z.array(z.number().max(duration + 1)).parse(
      value.recordingNotes.map((note) => note.at),
    );
  const { bookmarks, assistantRanges, recordingNotes } = value;
  return {
    bookmarks,
    assistantRanges,
    ...(recordingNotes?.length && { recordingNotes }),
  };
}
export function writeMarks(c: {
  bookmarks: number[];
  assistantRanges?: AssistantRange[];
  recordingNotes?: RecordingNote[];
}) {
  return JSON.stringify(
    c.assistantRanges?.length || c.recordingNotes?.length
      ? {
          version: 1,
          bookmarks: c.bookmarks,
          assistantRanges: c.assistantRanges ?? [],
          ...(c.recordingNotes?.length && { recordingNotes: c.recordingNotes }),
        }
      : c.bookmarks,
  );
}
export function overlapsAssistant(
  s: Pick<Segment, "start" | "end">,
  ranges: AssistantRange[],
) {
  return ranges.some((r) => s.start <= r.end + 0.45 && s.end >= r.start - 0.25);
}
export function familySegments(
  segments: Segment[],
  ranges: AssistantRange[] = [],
) {
  // Drop entire overlapping ASR segments, including mixed voices, before extraction.
  return segments.filter((s) => !overlapsAssistant(s, ranges));
}
