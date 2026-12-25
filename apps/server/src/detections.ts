import { claimStamp } from "./evidence.ts";
import {
  directionIssue,
  citationIssue,
  literalName,
  type Extraction,
  type FamilyDocument,
} from "@raices/shared";
import type { Sql } from "./db.ts";

// The fallback also covers legacy proposals restored after the migration.
export async function captureDetections(tx: Sql, documentId: string) {
  await tx.all(
    `INSERT INTO document_detections(document_id,detection_id,original_name,target_id,decision)
 SELECT dp.document_id,p.id,p.name,p.id,'baseline'
 FROM document_people dp JOIN people p ON p.id=dp.person_id JOIN documents d ON d.id=dp.document_id AND d.family_id=p.family_id
 WHERE dp.document_id=? AND NOT EXISTS (SELECT 1 FROM document_detections t WHERE t.document_id=dp.document_id AND t.target_id=p.id)
 ON CONFLICT DO NOTHING`,
    [documentId],
  );
}

export async function documentEvidenceIssue(
  tx: Sql,
  documentId: string,
  claimId: string,
  involved: string[],
) {
  const [source] = await tx.all(
    `SELECT t.extracted_text,o.quote,c.quote AS current_quote,c.statement,c.person_id,v.annotation FROM source_documents t JOIN document_claims c ON c.document_id=t.id JOIN source_document_claims o ON o.id=c.id LEFT JOIN evidence_reviews v ON v.document_claim=c.id WHERE t.id=? AND c.id=?`,
    [documentId, claimId],
  );
  if (!source) return "No se conserva la cita original.";
  if (source.annotation) {
    const note = JSON.parse(source.annotation);
    if (note.review === "contradictory")
      return "Resuelve la contradicción en la evidencia antes de confirmar.";
    if (
      note.reasoning === "hypothesis" ||
      note.stamp !==
        claimStamp(source.statement, source.current_quote, source.person_id)
    )
      return "Revisa la evidencia antes de confirmar.";
  }
  const rows = await tx.all(
    "SELECT * FROM document_detections WHERE document_id=?",
    [documentId],
  );
  const names: NonNullable<FamilyDocument["detections"]> = rows.map((x) => ({
    id: x.detection_id,
    name: x.original_name,
    targetId: x.target_id,
    decision: x.decision,
  }));
  const issue = citationIssue(
    source.extracted_text,
    source.quote,
    involved,
    names,
  );
  if (issue) return issue;
  for (const r of await tx.all(
    "SELECT person_a,person_b,type FROM document_relationships WHERE document_id=? AND claim_id=?",
    [documentId, claimId],
  )) {
    for (const a of names.filter((n) => n.targetId === r.person_a))
      for (const b of names.filter((n) => n.targetId === r.person_b)) {
        const reason = directionIssue(source.quote, a.name, b.name, r.type);
        if (reason) return reason;
      }
  }
}

// Only labels grounded in the file may be retained. Do not copy model-only
// names, fabricated quotes or inferred relationships into a family record.
export async function saveExclusions(
  db: Sql,
  id: string,
  text: string,
  raw: Extraction,
  kept: Extraction,
) {
  const insert = (kind: string, i: number, label: string, reason: string) =>
    db.all(
      "INSERT INTO document_exclusions(document_id,kind,ordinal,label,reason) VALUES(?,?,?,?,?)",
      [id, kind, i + 1, label, reason],
    );
  const persons = new Set(kept.people.map((p) => p.key));
  for (const [i, p] of raw.people.entries()) {
    if (persons.delete(p.key)) continue;
    const found = literalName(text, p.name);
    await insert(
      "person",
      i,
      found ? p.name : "Nombre sin verificar",
      found
        ? "No hay una cita válida que vincule esta mención a un dato."
        : "El nombre propuesto no aparece en el texto leído.",
    );
  }
  const signature = (r: Extraction["relationships"][number]) =>
    JSON.stringify([r.fromKey, r.toKey, r.type.trim(), r.claimKey]);
  const remaining = kept.relationships.map(signature);
  for (const [i, r] of raw.relationships.entries()) {
    const index = remaining.indexOf(signature(r));
    if (index >= 0) {
      remaining.splice(index, 1);
      continue;
    }
    const quote = raw.claims.find((c) => c.key === r.claimKey)?.quote;
    const endpoints = [r.fromKey, r.toKey].map(
      (k) => raw.people.find((p) => p.key === k)?.name,
    );
    const reason =
      !quote?.trim() || !text.includes(quote)
        ? "Sin cita literal válida."
        : endpoints.some((n) => !n || !literalName(text, n))
          ? "Nombre incompleto en el documento."
          : endpoints.some((n) => !literalName(quote, n!))
            ? "Nombre fuera de la cita. Comprueba el encabezado y la entrada de la lista."
            : "No se verificó el parentesco o su dirección en la cita.";
    await insert("relation", i, "Vínculo sin verificar", reason);
  }
}
