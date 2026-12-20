import { passageEdit } from "@raices/shared";
import type { Sql } from "./db.ts";

export async function savePassages(
  db: Sql,
  family: string,
  document: string,
  claim: string,
  body: unknown,
) {
  const { revision, passages } = passageEdit.parse(body);
  return db.transaction(async (tx) => {
    const [row] = await tx.all(
      `SELECT d.mime_type, d.status, COALESCE(o.extracted_text,d.extracted_text) AS original,
 p.passages,p.revision FROM documents d JOIN document_claims c ON c.document_id=d.id
 LEFT JOIN source_documents o ON o.id=d.id LEFT JOIN document_passages p ON p.claim_id=c.id
 WHERE d.family_id=? AND d.id=? AND c.id=?${process.env.DATABASE_URL ? " FOR UPDATE OF d,c" : ""}`,
      [family, document, claim],
    );
    if (!row) return 404;
    if (row.status !== "ready") return 409;
    if (
      passages.some(
        (p) =>
          !row.original.includes(p.quote) ||
          (row.mime_type.startsWith("image/") && p.page !== 1),
      ) ||
      new Set(passages.map((p) => JSON.stringify(p))).size !== passages.length
    )
      return 422;
    const serialized = JSON.stringify(passages);
    if (row.passages === serialized) return 200;
    if ((row.revision ?? 0) !== revision) return 409;
    const changed = await tx.all(
      `INSERT INTO document_passages(claim_id,revision,passages) VALUES(?,?,?)
 ON CONFLICT(claim_id) DO UPDATE SET revision=excluded.revision,passages=excluded.passages
 WHERE document_passages.revision=? RETURNING revision`,
      [claim, revision + 1, serialized, revision],
    );
    return changed.length ? 200 : 409;
  });
}
