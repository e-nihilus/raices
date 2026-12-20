import { z } from "zod";
import type { Express } from "express";
import type { InternalEvidence, SourceSearch } from "@raices/shared";
import { FamilyConflict, lockFamily } from "./store.ts";
import { claimStamp, fingerprint } from "./evidence.ts";
import type { Sql, Row } from "./db.ts";

async function facts(db: Sql, family: string, person: string) {
  const result: InternalEvidence[] = [];
  for (const kind of ["audio", "document"] as const) {
    const audio = kind === "audio";
    const rows = await db.all(
      `SELECT c.*,s.title,s.id AS source_id,o.quote AS original_quote,o.statement AS original_statement,t.${audio ? "text" : "extracted_text"} AS literal,v.annotation
 FROM ${audio ? "claims" : "document_claims"} c
 JOIN ${audio ? "conversations" : "documents"} s ON s.id=c.${audio ? "conversation_id" : "document_id"}
 JOIN ${audio ? "source_claims" : "source_document_claims"} o ON o.id=c.id
 JOIN ${audio ? "source_segments" : "source_documents"} t ON t.id=${audio ? "c.segment_id" : "s.id"}
 LEFT JOIN evidence_reviews v ON v.${audio ? "audio_claim" : "document_claim"}=c.id AND v.family_id=s.family_id
 WHERE s.family_id=? AND c.certainty='confirmed' AND (c.person_id=? OR EXISTS (
 SELECT 1 FROM ${audio ? "audio_relationship_assertions" : "document_relationships"} r WHERE r.family_id=s.family_id AND r.claim_id=c.id AND (r.person_a=? OR r.person_b=?)))`,
      [family, person, person, person],
    );
    for (const r of rows) {
      if (!r.original_quote.trim() || !r.literal.includes(r.original_quote))
        continue;
      const note = r.annotation ? JSON.parse(r.annotation) : null;
      if (
        note
          ? note.review !== "supported" ||
            note.reasoning !== "direct" ||
            note.stamp !== claimStamp(r.statement, r.quote, r.person_id)
          : r.quote !== r.original_quote || r.statement !== r.original_statement
      )
        continue;
      result.push({
        kind,
        id: r.id,
        sourceId: r.source_id,
        segmentId: r.segment_id,
        statement: r.statement,
        quote: r.original_quote,
        title: r.title,
        stamp: fingerprint([
          family,
          person,
          kind,
          r.id,
          r.statement,
          r.quote,
          r.person_id,
          r.annotation,
        ]),
      });
    }
  }
  return result;
}
function readSearch(
  row: Row,
  history: Row[],
  options: InternalEvidence[],
): SourceSearch {
  const { text, citations } = JSON.parse(row.result) as SourceSearch;
  return {
    id: row.id,
    query: row.query,
    createdAt: row.created_at,
    text,
    citations: citations.map((c, index) => {
      const latest = history.find(
        (h) => h.search_id === row.id && h.citation_index === index,
      );
      const fact = options.find(
        (f) =>
          f.id === latest?.claim_id &&
          f.kind === latest?.claim_kind &&
          f.stamp === latest?.stamp,
      );
      return {
        url: c.url,
        title: c.title,
        start: c.start,
        end: c.end,
        review: latest
          ? {
              revision: latest.revision,
              reviewer: latest.reviewer,
              reviewedAt: latest.reviewed_at,
              decision: latest.decision,
              note: latest.note,
              stale: latest.decision === "accepted" && !fact,
              fact,
            }
          : undefined,
      };
    }),
  };
}
export async function researchResults(
  db: Sql,
  family: string,
  person: string,
  rows: Row[],
) {
  if (!rows.length) return [];
  const history = await db.all(
    "SELECT v.* FROM source_reviews v JOIN person_source_searches s ON s.id=v.search_id WHERE s.family_id=? AND s.person_id=? ORDER BY v.revision DESC",
    [family, person],
  );
  const options = history.length ? await facts(db, family, person) : [];
  return rows.map((row) => readSearch(row, history, options));
}
export function researchRoutes(app: Express, db: Sql) {
  app.get("/people/:id/source-evidence", async (req, res) => {
    res.json(
      await facts(db, res.locals.familyId, z.uuid().parse(req.params.id)),
    );
  });
  app.post("/people/:id/sources/:searchId/review", async (req, res) => {
    const person = z.uuid().parse(req.params.id),
      search = z.uuid().parse(req.params.searchId);
    const { familyId: family, userId } = res.locals;
    const input = z
      .object({
        index: z.number().int().nonnegative(),
        revision: z.number().int().nonnegative(),
        decision: z.enum(["pending", "accepted", "rejected"]),
        note: z.string().trim().min(1).max(500),
        stamp: z.string().length(64).optional(),
      })
      .parse(req.body);
    const found = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      const [row] = await tx.all(
        "SELECT * FROM person_source_searches WHERE id=? AND person_id=? AND family_id=?",
        [search, person, family],
      );
      if (!row) return false;
      const { text, citations } = JSON.parse(row.result) as SourceSearch;
      const c = citations[input.index];
      if (
        !c ||
        !/^https?:\/\//i.test(c.url) ||
        !Number.isInteger(c.start) ||
        !Number.isInteger(c.end) ||
        c.start < 0 ||
        c.end > text.length ||
        c.end <= c.start ||
        !text.slice(c.start, c.end).trim()
      )
        throw new FamilyConflict("Falta una referencia externa válida.");
      const [latest] = await tx.all(
        "SELECT MAX(revision) AS version FROM source_reviews WHERE search_id=? AND citation_index=?",
        [search, input.index],
      );
      if ((latest.version ?? 0) !== input.revision)
        throw new FamilyConflict(
          "La decisión ha cambiado. Vuelve a abrir la ficha.",
        );
      let selected: InternalEvidence | undefined;
      if (input.decision === "accepted") {
        selected = (await facts(tx, family, person)).find(
          (f) => f.stamp === input.stamp,
        );
        if (!selected)
          throw new FamilyConflict(
            "Selecciona una afirmación confirmada de esta ficha con cita literal vigente.",
          );
      }
      await tx.all(
        "INSERT INTO source_reviews(search_id,citation_index,revision,reviewer,reviewed_at,decision,note,claim_kind,claim_id,stamp) VALUES(?,?,?,?,?,?,?,?,?,?)",
        [
          search,
          input.index,
          input.revision + 1,
          userId,
          new Date().toISOString(),
          input.decision,
          input.note,
          selected?.kind ?? null,
          selected?.id ?? null,
          selected?.stamp ?? null,
        ],
      );
      return true;
    });
    if (!found) return res.sendStatus(404);
    res.json({ ok: true });
  });
}
