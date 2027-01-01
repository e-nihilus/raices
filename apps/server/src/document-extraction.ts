import { saveAliasInfo } from "./alias-info.ts";
import { relationshipIdentityKey, type Extraction } from "@raices/shared";
import { randomUUID } from "node:crypto";
import { type Sql } from "./db.ts";
import { saveExclusions } from "./detections.ts";
import { documentEvidence, matchDocumentPeople } from "./document-review.ts";
import { birthConflicts } from "./person-identity.ts";
import {
  json,
  lockFamily,
  recordedRelations,
  visibleTreePeople,
} from "./store.ts";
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
        await saveAliasInfo(
          tx,
          id,
          item.aliases,
          "document",
          [],
          undefined,
          documentId,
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
