import { isPublicProcessingError } from "./ai-evidence.ts";
import { type Sql } from "./db.ts";
import { extractDocumentFacts, readDocumentText } from "./document-ai.ts";
import { saveDocumentExtraction } from "./document-extraction.ts";
import { readDocumentFile } from "./document-storage.ts";
import { quotaError, withQuota } from "./quota.ts";
import { recordedRelations, visibleTreePeople } from "./store.ts";
import { inAttempt } from "./usage.ts";
export async function processNextDocument(
  db: Sql,
  providers = { readDocumentFile, readDocumentText, extractDocumentFacts },
) {
  if (
    !process.env.OPENAI_API_KEY &&
    providers.readDocumentText === readDocumentText
  )
    return false;
  const now = new Date().toISOString();
  const lease = new Date(Date.now() + 30 * 60_000).toISOString();
  const [job] = await db.all(
    "UPDATE document_processing_jobs SET status='running',attempts=attempts+1,lease_until=? WHERE id=(SELECT id FROM document_processing_jobs WHERE ((status='queued' AND available_at<=?) OR (status='running' AND lease_until<?)) AND NOT EXISTS (SELECT 1 FROM media_permissions m LEFT JOIN account_preferences p ON CAST(p.user_id AS TEXT)=m.manager WHERE m.document_id=document_processing_jobs.document_id AND COALESCE(p.ai_consent,'off')<>'v1') ORDER BY available_at LIMIT 1) AND ((status='queued' AND available_at<=?) OR (status='running' AND lease_until<?)) RETURNING *",
    [lease, now, now, now, now],
  );
  if (!job) return false;
  const heartbeat = setInterval(() => {
    void db
      .all("UPDATE document_processing_jobs SET lease_until=? WHERE id=?", [
        new Date(Date.now() + 30 * 60_000).toISOString(),
        job.id,
      ])
      .catch(() => {});
  }, 60_000);
  try {
    const [doc] = await db.all(
      "SELECT d.*,m.manager FROM documents d LEFT JOIN media_permissions m ON m.document_id=d.id WHERE d.id=?",
      [job.document_id],
    );
    if (!doc || doc.status === "ready") return true;
    const runStage = <T>(stage: string, fn: () => Promise<T>) =>
      withQuota(
        db,
        doc.manager ?? doc.family_id,
        "document:" + job.id + ":" + job.available_at + ":" + stage,
        () => inAttempt(job.attempts, fn),
      );
    let text: string = doc.extracted_text;
    if (!text) {
      await db.all(
        "UPDATE documents SET status='reading',error=NULL WHERE id=? AND status<>'ready'",
        [doc.id],
      );
      text = await runStage("read", async () =>
        providers.readDocumentText(
          await providers.readDocumentFile(doc.storage_path),
          doc.mime_type,
        ),
      );
      await db.all(
        "UPDATE documents SET extracted_text=? WHERE id=? AND status<>'ready'",
        [text, doc.id],
      );
    }
    await db.all(
      "UPDATE documents SET status='extracting' WHERE id=? AND status<>'ready'",
      [doc.id],
    );
    const people = await visibleTreePeople(db, doc.family_id);
    const relationships = await recordedRelations(db, doc.family_id);
    const [context] = await db.all(
      "SELECT perspective_id FROM document_context WHERE document_id=?",
      [doc.id],
    );
    const extraction = text
      ? await runStage("facts", () =>
          providers.extractDocumentFacts(
            text,
            people,
            relationships,
            context?.perspective_id,
          ),
        )
      : {
          summary:
            doc.mime_type === "video/mp4"
              ? "Vídeo conservado sin transcripción."
              : "No se encontró texto legible.",
          people: [],
          claims: [],
          relationships: [],
          events: [],
        };
    await saveDocumentExtraction(db, doc.id, extraction);
  } catch (error) {
    const denied = quotaError(error);
    if (denied) {
      await db.transaction(async (tx) => {
        const changed = await tx.all(
          "UPDATE document_processing_jobs SET status='queued',attempts=attempts-1,lease_until=NULL,available_at=?,error=? WHERE id=? AND attempts=? AND status='running' RETURNING id",
          [
            new Date(
              Math.max(Date.now() + 60000, denied.retryAt),
            ).toISOString(),
            denied.message,
            job.id,
            job.attempts,
          ],
        );
        if (changed.length)
          await tx.all(
            "UPDATE documents SET status='queued',error=? WHERE id=? AND status<>'ready'",
            [denied.message, job.document_id],
          );
      });
      return true;
    }
    const message = isPublicProcessingError(error)
      ? error.message
      : "No se pudo procesar el documento. Revisa el archivo y la configuración de OpenAI.";
    const retry = job.attempts < 3;
    await db.all(
      "UPDATE document_processing_jobs SET status=?,error=?,lease_until=NULL,available_at=? WHERE id=? AND status<>'done'",
      [
        retry ? "queued" : "failed",
        message,
        new Date(Date.now() + job.attempts * 30_000).toISOString(),
        job.id,
      ],
    );
    await db.all(
      "UPDATE documents SET status=?,error=? WHERE id=? AND status<>'ready'",
      [retry ? "queued" : "failed", message, job.document_id],
    );
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}
