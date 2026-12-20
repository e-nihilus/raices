import { createHash, randomUUID } from "node:crypto";
import type { Segment } from "@raices/shared";
import { saveAudio, deleteAudio } from "./audio.ts";
import type { Sql } from "./db.ts";

// Never trust client-supplied transcripts. Match the bytes within one family.
// Unfinished interviews expire without persisting any temporary text.
export function turnCache() {
  const cache = new Map<string, Segment[]>();
  const key = (family: string, bytes: Buffer) =>
    family + ":" + createHash("sha256").update(bytes).digest("hex");
  return {
    get: (family: string, bytes: Buffer) => cache.get(key(family, bytes)),
    forget: (family: string, bytes: Buffer) => cache.delete(key(family, bytes)),
    put(family: string, bytes: Buffer, segments: Segment[]) {
      const id = key(family, bytes);
      if (cache.has(id)) return;
      if (cache.size >= 100) cache.delete(cache.keys().next().value!);
      cache.set(id, segments);
      const firstId = segments[0]?.id;
      setTimeout(
        () => {
          if (cache.get(id)?.[0]?.id === firstId) cache.delete(id);
        },
        60 * 60 * 1000,
      ).unref();
    },
  };
}
export async function uploadOriginals(
  family: string,
  files: Express.Multer.File[],
  cache: ReturnType<typeof turnCache>,
  saved: string[],
) {
  const originals = [];
  for (const file of files) {
    const path = family + "/" + randomUUID();
    const mime = file.mimetype.split(";")[0];
    const segments = cache.get(family, file.buffer);
    await saveAudio(path, file.buffer, mime);
    saved.push(path);
    originals.push({ path, mime, segments });
  }
  return originals;
}
export async function keepOriginals(
  db: Sql,
  id: string,
  originals: Awaited<ReturnType<typeof uploadOriginals>>,
) {
  for (const [i, { path, mime, segments }] of originals.entries()) {
    await db.all(
      "INSERT INTO interview_originals(conversation_id,position,audio_path,mime_type,transcript) VALUES(?,?,?,?,?)",
      [id, i + 1, path, mime, segments ? JSON.stringify(segments) : null],
    );
    if (originals.length === 1 && segments)
      await db.all(
        "INSERT INTO audio_progress(conversation_id,transcript) VALUES(?,?)",
        [id, JSON.stringify(segments.map((s) => ({ ...s, id: randomUUID() })))],
      );
  }
}
export async function removeOriginals(paths: string[]) {
  const results = await Promise.allSettled(paths.map(deleteAudio));
  if (results.some((r) => r.status === "rejected"))
    throw Error("No se pudieron eliminar todas las respuestas originales");
}

export function compareTurns(turns: (Segment[] | null)[], mix: Segment[]) {
  const available = turns.filter((s): s is Segment[] => s !== null);
  const words = (segments: Segment[]) =>
    segments
      .map((s) => s.text)
      .join(" ")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const voices = (segments: Segment[]) =>
    new Set(segments.map((s) => s.speaker).filter(Boolean)).size;
  const original = words(available.flat()),
    merged = words(mix);
  // Labels are local to each request. Never sum counts across recordings.
  return {
    total: turns.length,
    available: available.length,
    turnVoices: turns.map((t) => (t ? voices(t) : null)),
    mixVoices: voices(mix),
    sameWords:
      available.length === turns.length
        ? original.join(" ") === merged.join(" ")
        : null,
    reused: turns.length === 1 && !!turns[0],
  };
}
