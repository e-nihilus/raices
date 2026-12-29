import {withQuota,quotaError} from "./quota.ts";
import { digital, directText } from "./digital-document.ts";
import { inAttempt } from "./usage.ts";
import {
  captureDetections,
  documentEvidenceIssue,
  saveExclusions,
} from "./detections.ts";
import { birthConflicts } from "./person-identity.ts";
import { isPublicProcessingError } from "./ai-evidence.ts";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  relationshipIdentityKey,
  type Extraction,
  type Relationship,
} from "@raices/shared";
import {
  documentCandidates,
  documentClaimError,
  documentEvidence,
  matchDocumentPeople,
} from "./document-review.ts";
import { cloud } from "./audio.ts";
import { dataDir, type Sql } from "./db.ts";
import { extractDocumentFacts, readDocumentText } from "./document-ai.ts";
import {
  FamilyConflict,
  json,
  lockFamily,
  personFrom,
  visibleTreePeople,
  recordedRelations,
} from "./store.ts";

const directory = join(dataDir, "documents");
export const supportedDocuments = [
  ...digital,
  "video/mp4",
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
];
export function validDocumentFile(buffer: Buffer, mime: string) {
  if (digital.includes(mime)) {
    try {
      directText(buffer, mime);
      return true;
    } catch {
      return false;
    }
  }
  if (mime === "video/mp4")
    return (
      buffer.length > 16 &&
      buffer.subarray(4, 8).toString() === "ftyp" &&
      /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(
        buffer.subarray(8, 12).toString(),
      )
    );
  if (mime === "application/pdf")
    return buffer.subarray(0, 5).toString() === "%PDF-";
  if (mime === "image/jpeg") return buffer[0] === 0xff && buffer[1] === 0xd8;
  if (mime === "image/png")
    return buffer
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/webp")
    return (
      buffer.subarray(0, 4).toString() === "RIFF" &&
      buffer.subarray(8, 12).toString() === "WEBP"
    );
  return false;
}
export async function saveDocumentFile(
  path: string,
  buffer: Buffer,
  mime: string,
) {
  if (cloud) {
    const { error } = await cloud.storage
      .from("family-documents")
      .upload(path, buffer, { contentType: mime, upsert: false });
    if (error) throw error;
  } else {
    await mkdir(join(directory, path.split("/")[0]), { recursive: true });
    await writeFile(join(directory, path), buffer, { mode: 0o600, flag: "wx" });
  }
}
export async function readDocumentFile(path: string) {
  if (cloud) {
    const { data, error } = await cloud.storage
      .from("family-documents")
      .download(path);
    if (error) throw error;
    return Buffer.from(await data.arrayBuffer());
  }
  return readFile(join(directory, path));
}
export async function deleteDocumentFile(path: string) {
  if (cloud) {
    const { error } = await cloud.storage
      .from("family-documents")
      .remove([path]);
    if (error) throw error;
  } else await rm(join(directory, path), { force: true });
}

export async function saveDocumentExtraction(
  db: Sql,
  documentId: string,
  raw: Extraction & { detected?: Extraction },
) {
  await db.transaction(async (tx) => {
    const [document] = await tx.all("SELECT * FROM documents WHERE id=?", [
      documentId,
    ]);
    if (!document || document.status === "ready") return;
    await lockFamily(tx, document.family_id);
    const [current] = await tx.all(
      "SELECT status,extracted_text FROM documents WHERE id=?",
      [documentId],
    );
    if (!current || current.status === "ready") return;
    const people = await visibleTreePeople(tx, document.family_id);
    const known = await recordedRelations(tx, document.family_id);
    const extraction = documentEvidence(raw, current.extracted_text);
    await saveExclusions(
      tx,
      documentId,
      current.extracted_text,
      raw.detected ?? raw,
      extraction,
    );
    const matches = matchDocumentPeople(extraction, people, known);
    const conflictsByAge = await birthConflicts(
      tx,
      document.family_id,
      extraction,
    );
    for (const [key, p] of matches)
      if (conflictsByAge.has(JSON.stringify([key, p.id]))) matches.delete(key);
    const ids = new Map<string, string>();
    for (const item of extraction.people) {
      const match = matches.get(item.key);
      const id = match?.id || randomUUID();
      ids.set(item.key, id);
      if (!match) {
        await tx.all(
          "INSERT INTO people(id,family_id,name,aliases,candidate_ids) VALUES(?,?,?,?,?)",
          [id, document.family_id, item.name, json(item.aliases), "[]"],
        );
        await tx.all(
          "INSERT INTO document_pending_people(person_id) VALUES(?) ON CONFLICT DO NOTHING",
          [id],
        );
      }
      await tx.all(
        "INSERT INTO document_detections(document_id,detection_id,original_name,target_id,decision) VALUES(?,?,?,?,?)",
        [documentId, id, item.name, id, match ? "matched" : "pending"],
      );
      await tx.all(
        "INSERT INTO document_people(document_id,person_id) VALUES(?,?) ON CONFLICT DO NOTHING",
        [documentId, id],
      );
    }
    const claims = new Map<string, string>();
    for (const claim of extraction.claims) {
      const id = randomUUID();
      claims.set(claim.key, id);
      await tx.all(
        "INSERT INTO document_claims(id,document_id,person_id,quote,statement,certainty) VALUES(?,?,?,?,?,?)",
        [
          id,
          documentId,
          claim.personKey ? ids.get(claim.personKey) : null,
          claim.quote,
          claim.statement,
          claim.certainty,
        ],
      );
    }
    const seen = new Set<string>();
    let ordinal = (raw.detected ?? raw).relationships.length;
    for (const relation of extraction.relationships) {
      const fromId = ids.get(relation.fromKey)!;
      const toId = ids.get(relation.toKey)!;
      const key = JSON.stringify([
        relation.claimKey,
        relationshipIdentityKey({ fromId, toId, type: relation.type }),
        relation.type,
      ]);
      if (seen.has(key)) {
        await tx.all(
          "INSERT INTO document_exclusions(document_id,kind,ordinal,label,reason) VALUES(?,'relation',?,'Vínculo repetido','La misma cita ya incluye este vínculo.')",
          [documentId, ++ordinal],
        );
        continue;
      }
      seen.add(key);
      await tx.all(
        "INSERT INTO document_relationships(id,document_id,family_id,person_a,person_b,type,claim_id) VALUES(?,?,?,?,?,?,?)",
        [
          randomUUID(),
          documentId,
          document.family_id,
          fromId,
          toId,
          relation.type,
          claims.get(relation.claimKey),
        ],
      );
    }
    for (const event of extraction.events) {
      const id = randomUUID();
      await tx.all(
        "INSERT INTO document_events(id,document_id,description,type,year,place,certainty) VALUES(?,?,?,?,?,?,?)",
        [
          id,
          documentId,
          event.description,
          event.type,
          event.year,
          event.place,
          event.certainty,
        ],
      );
      for (const personId of new Set(
        event.personKeys.map((key) => ids.get(key)),
      ))
        await tx.all(
          "INSERT INTO document_event_people(event_id,person_id) VALUES(?,?)",
          [id, personId],
        );
      for (const key of new Set(event.claimKeys))
        await tx.all(
          "INSERT INTO document_event_claims(event_id,claim_id) VALUES(?,?)",
          [id, claims.get(key)],
        );
    }
    await tx.all(
      "UPDATE documents SET status='ready',summary=?,error=NULL WHERE id=?",
      [extraction.summary, documentId],
    );
    await tx.all(
      "UPDATE document_processing_jobs SET status='done',lease_until=NULL,error=NULL WHERE document_id=?",
      [documentId],
    );
  });
}

async function documentLinks(
  tx: Sql,
  documentId: string,
): Promise<Relationship[]> {
  const rows = await tx.all(
    "SELECT * FROM document_relationships WHERE document_id=?",
    [documentId],
  );
  return rows.map((r) => ({
    id: r.id,
    fromId: r.person_a,
    toId: r.person_b,
    type: r.type,
    claimId: r.claim_id,
  }));
}

async function approve(
  tx: Sql,
  family: string,
  documentId: string,
  claimId: string,
  newPersonIds: string[],
  reviewedIds?: string[],
) {
  const [claim] = await tx.all(
    "SELECT c.* FROM document_claims c JOIN documents d ON d.id=c.document_id WHERE c.id=? AND d.id=? AND d.family_id=? AND d.status='ready'",
    [claimId, documentId, family],
  );
  if (!claim) return false;
  if (claim.certainty === "confirmed") return true;
  const people = await visibleTreePeople(tx, family);
  const known = await recordedRelations(tx, family);
  const proposals = await documentLinks(tx, documentId);
  const links = proposals.filter((r) => r.claimId === claimId);
  const involved = new Set(links.flatMap((r) => [r.fromId, r.toId]));
  if (claim.person_id) involved.add(claim.person_id);
  if (
    reviewedIds &&
    (reviewedIds.length !== involved.size ||
      [...involved].some((id) => !reviewedIds.includes(id)))
  )
    throw new FamilyConflict(
      "Las fichas vinculadas han cambiado. Actualiza el documento y revisa el dato.",
    );
  await captureDetections(tx, documentId);
  const issue = await documentEvidenceIssue(tx, documentId, claimId, [
    ...involved,
  ]);
  if (issue) throw new FamilyConflict(issue);
  const reason = documentClaimError(
    claim.person_id,
    links,
    people,
    known,
    claim.certainty,
  );
  if (reason) throw new FamilyConflict(reason);
  const visible = new Set(people.map((p) => p.id));
  const pending = (
    await tx.all(
      `SELECT p.* FROM people p JOIN document_people dp ON dp.person_id=p.id
       JOIN document_pending_people q ON q.person_id=p.id
       WHERE dp.document_id=? AND p.family_id=?`,
      [documentId, family],
    )
  ).map(personFrom);
  for (const id of involved) {
    if (visible.has(id)) continue;
    const person = pending.find((p) => p.id === id);
    if (!person)
      throw new FamilyConflict(
        "Revisa la identidad de las personas de este dato.",
      );
    const matches = documentCandidates(person, proposals, people, known);
    if (matches.length && !newPersonIds.includes(id))
      throw new FamilyConflict(
        `Revisa las posibles coincidencias de ${person.name} antes de crear otra ficha.`,
      );
  }
  await tx.all(
    "INSERT INTO document_approvals(claim_id,previous) VALUES(?,?) ON CONFLICT(claim_id) DO UPDATE SET previous=excluded.previous",
    [claimId, claim.certainty],
  );
  await tx.all(
    "UPDATE document_claims SET certainty='confirmed' WHERE id=? AND document_id=?",
    [claimId, documentId],
  );
  return true;
}

export function confirmDocumentClaim(
  db: Sql,
  family: string,
  doc: string,
  id: string,
  distinct: string[],
  reviewed?: string[],
) {
  return db.transaction(async (tx) => {
    await lockFamily(tx, family);
    return approve(tx, family, doc, id, distinct, reviewed);
  });
}
export function reviewImport(
  db: Sql,
  family: string,
  doc: string,
  items: { id: string; reviewedIds: string[] }[],
  distinct: string[],
  undo = false,
) {
  return db.transaction(async (tx) => {
    await lockFamily(tx, family);
    if (undo) {
      const rows = await tx.all(
        "SELECT c.id,c.certainty,a.previous FROM document_approvals a JOIN document_claims c ON c.id=a.claim_id JOIN documents d ON c.document_id=d.id WHERE d.id=? AND d.family_id=? AND c.certainty='confirmed'",
        [doc, family],
      );
      if (
        !rows.length ||
        rows.length !== items.length ||
        rows.some(
          (r) =>
            r.certainty !== "confirmed" || !items.some((i) => i.id === r.id),
        )
      )
        throw new FamilyConflict(
          "Las aprobaciones han cambiado. Actualiza el documento.",
        );
      for (const row of rows) {
        await tx.all("UPDATE document_claims SET certainty=? WHERE id=?", [
          row.previous,
          row.id,
        ]);
        await tx.all("DELETE FROM document_approvals WHERE claim_id=?", [
          row.id,
        ]);
      }
      return;
    }
    for (const item of items)
      if (
        !(await approve(tx, family, doc, item.id, distinct, item.reviewedIds))
      )
        throw new FamilyConflict("La propuesta ya no está disponible.");
  });
}

// Resolve only this document's references. Older imports may share a pending
// person across documents, so a global people merge would alter unrelated files.
export async function linkDocumentPerson(
  db: Sql,
  family: string,
  documentId: string,
  personId: string,
  targetId: string,
) {
  return db.transaction(async (tx) => {
    await lockFamily(tx, family);
    const [source] = await tx.all(
      `SELECT p.id FROM people p
       JOIN document_people dp ON dp.person_id=p.id
       JOIN documents d ON d.id=dp.document_id
       JOIN document_pending_people q ON q.person_id=p.id
       WHERE d.id=? AND d.family_id=? AND p.family_id=? AND p.id=? AND d.status='ready'`,
      [documentId, family, family, personId],
    );
    if (!source) return false;
    const people = await visibleTreePeople(tx, family);
    if (!people.some((p) => p.id === targetId)) return false;
    if (people.some((p) => p.id === personId))
      throw new FamilyConflict(
        "Esta persona ya tiene ficha. Actualiza el documento.",
      );
    const links = await documentLinks(tx, documentId);
    for (const r of links) {
      if (
        (r.fromId === personId && r.toId === targetId) ||
        (r.toId === personId && r.fromId === targetId)
      )
        throw new FamilyConflict(
          "El documento relaciona estas dos personas entre sí. Revisa las fichas.",
        );
    }
    await captureDetections(tx, documentId);
    await tx.all(
      "UPDATE document_detections SET target_id=?,decision='linked' WHERE document_id=? AND target_id=?",
      [targetId, documentId, personId],
    );
    await tx.all(
      "INSERT INTO document_people(document_id,person_id) VALUES(?,?) ON CONFLICT DO NOTHING",
      [documentId, targetId],
    );
    await tx.all(
      "UPDATE document_claims SET person_id=? WHERE document_id=? AND person_id=?",
      [targetId, documentId, personId],
    );
    await tx.all(
      "UPDATE document_relationships SET person_a=? WHERE document_id=? AND person_a=?",
      [targetId, documentId, personId],
    );
    await tx.all(
      "UPDATE document_relationships SET person_b=? WHERE document_id=? AND person_b=?",
      [targetId, documentId, personId],
    );
    await tx.all(
      `INSERT INTO document_event_people(event_id,person_id)
       SELECT ep.event_id,? FROM document_event_people ep JOIN document_events e ON e.id=ep.event_id
       WHERE e.document_id=? AND ep.person_id=? ON CONFLICT DO NOTHING`,
      [targetId, documentId, personId],
    );
    await tx.all(
      "DELETE FROM document_event_people WHERE person_id=? AND event_id IN (SELECT id FROM document_events WHERE document_id=?)",
      [personId, documentId],
    );
    await tx.all(
      "DELETE FROM document_people WHERE document_id=? AND person_id=?",
      [documentId, personId],
    );
    await tx.all(
      `DELETE FROM people WHERE id=? AND family_id=?
      AND NOT EXISTS (SELECT 1 FROM person_genders WHERE person_id=people.id)
      AND NOT EXISTS (SELECT 1 FROM person_birthdays WHERE person_id=people.id)
      AND NOT EXISTS (SELECT 1 FROM document_people WHERE person_id=?)
      AND NOT EXISTS (SELECT 1 FROM conversation_pending_people WHERE person_id=?)`,
      [personId, family, personId, personId],
    );
    return true;
  });
}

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
    const [doc] = await db.all("SELECT d.*,m.manager FROM documents d LEFT JOIN media_permissions m ON m.document_id=d.id WHERE d.id=?", [
      job.document_id,
    ]);
    if (!doc || doc.status === "ready") return true;
    const runStage=<T>(stage:string,fn:()=>Promise<T>)=>withQuota(db,doc.manager??doc.family_id,"document:"+job.id+":"+job.available_at+":"+stage,()=>inAttempt(job.attempts,fn));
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
    const denied=quotaError(error);
    if(denied){
      await db.transaction(async tx=>{
        const changed=await tx.all("UPDATE document_processing_jobs SET status='queued',attempts=attempts-1,lease_until=NULL,available_at=?,error=? WHERE id=? AND attempts=? AND status='running' RETURNING id",[new Date(Math.max(Date.now()+60000,denied.retryAt)).toISOString(),denied.message,job.id,job.attempts]);
        if(changed.length)await tx.all("UPDATE documents SET status='queued',error=? WHERE id=? AND status<>'ready'",[denied.message,job.document_id]);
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
