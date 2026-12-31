import type { Row, Sql } from "./db.ts";

// Preserve the query's order within each parent, including rows with equal keys.
function groupRows(rows: Row[], key: string) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const id = row[key];
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return (id: string) => groups.get(id) ?? [];
}

export async function libraryRows(
  db: Sql,
  family: string,
  conversationsCount: number,
  documentsCount: number,
) {
  const empty = (): Row[] => [];
  const grouped = async (count: number, key: string, sql: string) =>
    count ? groupRows(await db.all(sql, [family]), key) : empty;
  const audio = (sql: string) =>
    grouped(conversationsCount, "conversation_id", sql);
  const document = (sql: string) => grouped(documentsCount, "document_id", sql);
  const conversations = "(SELECT id FROM conversations WHERE family_id=?)";
  const documents = "(SELECT id FROM documents WHERE family_id=?)";

  // Fetch each side of the many-to-many relations independently to avoid
  // multiplying people by claims or segments by speakers.
  async function events(source: "audio" | "document") {
    const prefix = source === "audio" ? "" : "document_";
    const parent = source === "audio" ? "conversation_id" : "document_id";
    const ids = source === "audio" ? conversations : documents;
    const scope = "FROM " + prefix + "events WHERE " + parent + " IN " + ids;
    const count = source === "audio" ? conversationsCount : documentsCount;
    const records = count
      ? await db.all(`SELECT * ${scope} ORDER BY year`, [family])
      : [];
    const rows = groupRows(records, parent);
    const people = await grouped(
      records.length,
      "event_id",
      `SELECT event_id, person_id FROM ${prefix}event_people WHERE event_id IN (SELECT id ${scope})`,
    );
    const claims = await grouped(
      records.length,
      "event_id",
      `SELECT event_id, claim_id FROM ${prefix}event_claims WHERE event_id IN (SELECT id ${scope})`,
    );
    return { rows, people, claims };
  }

  return {
    segments: await audio(`SELECT s.*, o.text AS original, o.origin,
      v.person_id AS override_id, v.inherit, v.revision FROM segments s
      LEFT JOIN source_segments o ON o.id=s.id
      LEFT JOIN segment_speakers v ON v.segment_id=s.id
      WHERE s.conversation_id IN ${conversations} ORDER BY s.conversation_id, s.start_time`),
    claims: await audio(`SELECT c.*, b.reason AS block_reason,
      o.quote AS original_quote, o.statement AS original_statement, o.origin AS quote_origin
      FROM claims c LEFT JOIN source_claims o ON o.id=c.id
      LEFT JOIN audio_link_blocks b ON b.claim_id=c.id
      WHERE c.conversation_id IN ${conversations}`),
    events: await events("audio"),
    speakers: await audio(`SELECT conversation_id, speaker, person_id, revision
      FROM conversation_speakers WHERE conversation_id IN ${conversations}`),
    participants: await audio(
      `SELECT * FROM conversation_participants WHERE conversation_id IN ${conversations}`,
    ),
    history: await audio(
      `SELECT * FROM summary_revisions WHERE conversation_id IN ${conversations} ORDER BY revision DESC`,
    ),
    documentEvents: await events("document"),
    relationships: await document(
      `SELECT * FROM document_relationships WHERE document_id IN ${documents}`,
    ),
    documentClaims:
      await document(`SELECT c.*, o.quote AS original_quote, o.statement AS original_statement,
      a.claim_id AS approved FROM document_claims c
      LEFT JOIN source_document_claims o ON o.id=c.id
      LEFT JOIN document_approvals a ON a.claim_id=c.id
      WHERE c.document_id IN ${documents}`),
    detections:
      await document(`SELECT document_id, detection_id, original_name, target_id, decision
      FROM document_detections WHERE document_id IN ${documents} ORDER BY detection_id`),
    exclusions: await document(`SELECT document_id, kind, ordinal, label, reason
      FROM document_exclusions WHERE document_id IN ${documents} ORDER BY kind, ordinal`),
    documentPeople: await document(
      `SELECT document_id, person_id FROM document_people WHERE document_id IN ${documents}`,
    ),
    peopleByName: await document(`SELECT dp.document_id, p.* FROM people p
      JOIN document_people dp ON dp.person_id=p.id
      JOIN documents d ON d.id=dp.document_id AND d.family_id=p.family_id
      WHERE d.family_id=? ORDER BY p.name`),
  };
}
