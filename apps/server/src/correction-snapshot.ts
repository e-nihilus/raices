import { formatTime, type Change } from "@raices/shared";
import type { Row, Sql } from "./db.ts";
import { evidenceKey } from "./evidence.ts";
import { FamilyConflict } from "./store.ts";

type RecordView = {
  table: string;
  id: string;
  label: string;
  sourceId?: string;
  fields: Record<string, string>;
  data: Row;
};
export type Snapshot = Map<string, RecordView>;
export const key = (table: string, id: string) => table + ":" + id;
export const fail = () =>
  new FamilyConflict(
    "La información cambió o ya no está disponible. Actualiza la vista previa.",
  );
const specs = [
  ["people", "name aliases", "people r WHERE r.family_id=?"],
  ["conversations", "title summary", "conversations r WHERE r.family_id=?"],
  [
    "documents",
    "title summary extracted_text",
    "documents r WHERE r.family_id=?",
  ],
  [
    "segments",
    "text",
    "segments r JOIN conversations c ON r.conversation_id=c.id WHERE c.family_id=?",
  ],
  [
    "claims",
    "quote statement certainty",
    "claims r JOIN conversations c ON r.conversation_id=c.id WHERE c.family_id=?",
  ],
  [
    "document_claims",
    "quote statement certainty",
    "document_claims r JOIN documents d ON r.document_id=d.id WHERE d.family_id=?",
  ],
  [
    "events",
    "description place",
    "events r JOIN conversations c ON r.conversation_id=c.id WHERE c.family_id=?",
  ],
  [
    "document_events",
    "description place",
    "document_events r JOIN documents d ON r.document_id=d.id WHERE d.family_id=?",
  ],
  ["relationships", "type", "relationships r WHERE r.family_id=?"],
  [
    "audio_relationship_citations",
    "type",
    "audio_relationship_citations r JOIN claims a ON a.id=r.claim_id JOIN conversations c ON c.id=a.conversation_id WHERE c.family_id=?",
  ],
] as const;

// Only project editable fields. Original snapshots, audio paths and raw
// extraction payloads cannot be addressed by a correction or its inverse.
export async function snapshot(tx: Sql, family: string, lock = false) {
  const records: Snapshot = new Map();
  for (const [table, cols, from] of specs) {
    const suffix = lock && process.env.DATABASE_URL ? " FOR UPDATE OF r" : "";
    const projection =
      table === "conversations" || table === "documents"
        ? "r.id,r.status," +
          cols
            .split(" ")
            .map((c) => "r." + c)
            .join(",")
        : "r.*";
    for (const row of await tx.all(
      `SELECT ${projection} FROM ${from} ORDER BY r.id${suffix}`,
      [family],
    )) {
      const owner = records.get(key("claims", row.claim_id));
      const sourceId =
        row.conversation_id ??
        row.document_id ??
        owner?.sourceId ??
        (table === "documents" || table === "conversations"
          ? row.id
          : undefined);
      const source = records.get(
        key(
          table.startsWith("document") ? "documents" : "conversations",
          sourceId,
        ),
      );
      const time =
        table === "segments"
          ? row.start_time
          : records.get(key("segments", row.segment_id))?.data.start_time;
      const label = [
        source?.data.title ?? row.title ?? row.name ?? "Ficha",
        time != null ? formatTime(time) : null,
      ]
        .filter(Boolean)
        .join(" · ");
      const fields: Record<string, string> = {};
      for (const f of cols.split(" "))
        if (typeof row[f] === "string") fields[f] = row[f];
      records.set(key(table, row.id), {
        table,
        id: row.id,
        fields,
        sourceId,
        label,
        data: row,
      });
    }
  }
  const notes = new Map(
    (
      await tx.all(
        "SELECT id,annotation FROM evidence_reviews WHERE family_id=?",
        [family],
      )
    ).map((r) => [r.id, r.annotation]),
  );
  for (const r of [...records.values()]) {
    if (!["claims", "document_claims"].includes(r.table)) continue;
    const id = evidenceKey(r.table === "claims" ? "audio" : "document", r.id);
    records.set(key("evidence_reviews", id), {
      ...r,
      table: "evidence_reviews",
      id,
      fields: { annotation: notes.get(id) ?? "" },
    });
  }
  return records;
}

export function diff(before: Snapshot, after: Snapshot) {
  const changes: Change[] = [];
  for (const [k, r] of before) {
    const next = after.get(k);
    if (!next) throw fail();
    for (const [field, value] of Object.entries(r.fields)) {
      if (next.fields[field] !== value)
        changes.push({
          table: r.table,
          id: r.id,
          sourceId: r.sourceId,
          label: r.label,
          field,
          before: value,
          after: next.fields[field],
        });
    }
  }
  return changes;
}
