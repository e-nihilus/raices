import {familySegments, readMarks} from "@raices/shared";
import { recognizeOwner } from "./voice-profiles.ts";
import { inAttempt } from "./usage.ts";
import type { Segment, Extraction } from "@raices/shared";
import { isPublicProcessingError } from "./ai-evidence.ts";
import { readAudio } from "./audio.ts";
import { transcribe, extract } from "./ai.ts";
import {
  visibleTreePeople,
  recordedRelations,
  saveExtraction,
} from "./store.ts";
import type { Sql } from "./db.ts";
import { processNextDocument } from "./documents.ts";
export async function processNext(
  db: Sql,
  providers = { transcribe, extract, readAudio },
) {
  if (
    (providers.transcribe === transcribe && !process.env.ELEVENLABS_API_KEY) ||
    (providers.extract === extract && !process.env.OPENAI_API_KEY)
  )
    return false;
  const now = new Date().toISOString();
  const lease = new Date(Date.now() + 30 * 60_000).toISOString();
  const [job] = await db.all(
    `UPDATE processing_jobs SET status='running',attempts=attempts+1,lease_until=? WHERE id=(SELECT id FROM processing_jobs WHERE (status='queued' AND available_at<=?) OR (status='running' AND lease_until<?) ORDER BY available_at LIMIT 1) AND ((status='queued' AND available_at<=?) OR (status='running' AND lease_until<?)) RETURNING *`,
    [lease, now, now, now, now],
  );
  if (!job) return false;
  let stage: "audio" | "transcription" | "extraction" | "save" = "audio";
  try {
    const [conversation] = await db.all(
      `SELECT c.*, m.manager, p.summary_style FROM conversations c
       LEFT JOIN media_permissions m ON m.conversation_id=c.id
       LEFT JOIN account_preferences p ON CAST(p.user_id AS TEXT)=m.manager
       WHERE c.id=?`,
      [job.conversation_id],
    );
    if (!conversation) return true;
    await db.all(
      "UPDATE conversations SET status='transcribing',error=NULL WHERE id=? AND status<>'ready'",
      [conversation.id],
    );
    const heartbeat = setInterval(() => {
      void db
        .all(
          "UPDATE processing_jobs SET lease_until=? WHERE id=? AND attempts=? AND status='running'",
          [
            new Date(Date.now() + 30 * 60_000).toISOString(),
            job.id,
            job.attempts,
          ],
        )
        .catch(() => {});
    }, 60_000);
    try {
      const [progress] = await db.all(
        "SELECT * FROM audio_progress WHERE conversation_id=?",
        [conversation.id],
      );
      const {assistantRanges}=readMarks(conversation.bookmarks);
      let segments: Segment[];
      let audio: Buffer | undefined;
      if (progress) segments = JSON.parse(progress.transcript);
      else {
        const original = await providers.readAudio(conversation.audio_path);
        audio = original;
        const [turn] = await db.all(
          "SELECT position FROM interview_originals WHERE conversation_id=? LIMIT 1",
          [conversation.id],
        );
        stage = "transcription";
        segments = await inAttempt(job.attempts, () =>
          providers.transcribe(
            original,
            conversation.mime_type,
            turn ? "mix" : "conversation",
            conversation.duration,
            assistantRanges,
          ),
        );
        segments = familySegments(segments,assistantRanges);
        const inserted = await db.all(
          "INSERT INTO audio_progress(conversation_id,transcript) VALUES(?,?) ON CONFLICT DO NOTHING RETURNING conversation_id",
          [conversation.id, JSON.stringify(segments)],
        );
        if (!inserted.length) return true;
      }
      const match = await recognizeOwner(db, conversation.family_id, conversation.manager, segments,
        async () => audio ?? providers.readAudio(conversation.audio_path),
      ).catch(() => {
        console.warn("No se pudo comparar la voz. Se conserva la transcripción sin identificar.");
        return undefined;
      });
      stage = "extraction";
      await db.all(
        "UPDATE conversations SET status='extracting' WHERE id=? AND status<>'ready'",
        [conversation.id],
      );
      let extraction: Extraction & { title?: string };
      if (progress?.facts) extraction = JSON.parse(progress.facts);
      else if (!segments.length && assistantRanges?.length) {
        extraction={summary:"Los fragmentos coinciden con consultas de voz. Revisa el audio original.",people:[],claims:[],relationships:[],events:[]};
      }
      else {
        const [people, relationships] = await Promise.all([
          visibleTreePeople(db, conversation.family_id),
          recordedRelations(db, conversation.family_id),
        ]);
        extraction = await inAttempt(job.attempts, () =>
          providers.extract(segments, people, relationships, conversation.summary_style ?? "standard",
            match && { label: match.label, name: match.name }),
        );
        await db.all(
          "UPDATE audio_progress SET facts=? WHERE conversation_id=?",
          [JSON.stringify(extraction), conversation.id],
        );
      }
      stage = "save";
      await saveExtraction(db, conversation.id, segments, extraction, match);
    } finally {
      clearInterval(heartbeat);
    }
  } catch (error) {
    // Provider details may include private data, so persist only a short, safe diagnostic.
    const providerStatus =
      error instanceof Error
        ? /^ElevenLabs rechazó la transcripción \((\d{3})\)$/.exec(
            error.message,
          )?.[1]
        : undefined;
    const status = Number(
      providerStatus ??
        (typeof error === "object" && error !== null && "status" in error
          ? error.status
          : 0),
    );
    const safeStatus =
      Number.isInteger(status) && status >= 400 && status <= 599
        ? status
        : undefined;
    console.error("Error al procesar audio", { stage, status: safeStatus });
    const message = isPublicProcessingError(error)
      ? error.message
      : stage === "audio"
        ? "No se pudo acceder al audio guardado. Revisa el almacenamiento del servidor."
        : stage === "transcription"
          ? `No se pudo transcribir el audio${safeStatus ? ` (ElevenLabs: ${safeStatus})` : ""}. Revisa la conexión y la configuración de transcripción.`
          : stage === "extraction"
            ? `No se pudo generar el resumen${safeStatus ? ` (OpenAI: ${safeStatus})` : ""}. Revisa la conexión y la configuración de OpenAI.`
            : "No se pudo guardar el resultado del procesamiento.";
    const retry = job.attempts < 3;
    await db.transaction(async (tx) => {
      const changed = await tx.all(
        "UPDATE processing_jobs SET status=?,error=?,lease_until=NULL,available_at=? WHERE id=? AND attempts=? AND status='running' RETURNING id",
        [
          retry ? "queued" : "failed",
          message,
          new Date(Date.now() + job.attempts * 30000).toISOString(),
          job.id,
          job.attempts,
        ],
      );
      if (changed.length)
        await tx.all(
          "UPDATE conversations SET status=?,error=? WHERE id=? AND status<>'ready'",
          [retry ? "queued" : "failed", message, job.conversation_id],
        );
    });
  }
  return true;
}
export function startWorker(db: Sql) {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await processNext(db);
      await processNextDocument(db);
    } catch {
      console.error("Error de cola; se volverá a intentar.");
    } finally {
      busy = false;
    }
  }, 2000);
  return () => clearInterval(timer);
}
