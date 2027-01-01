import { type Relationship } from "@raices/shared";
import { type Sql } from "./db.ts";
import { captureDetections, documentEvidenceIssue } from "./detections.ts";
import { documentCandidates, documentClaimError } from "./document-review.ts";
import {
  FamilyConflict,
  lockFamily,
  personFrom,
  recordedRelations,
  visibleTreePeople,
} from "./store.ts";
export { processNextDocument } from "./document-analysis.ts";
export { saveDocumentExtraction } from "./document-extraction.ts";
export {
  deleteDocumentFile,
  readDocumentFile,
  saveDocumentFile,
  validDocumentFile,
} from "./document-storage.ts";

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
