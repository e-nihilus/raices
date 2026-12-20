import { z } from "zod";
import type { Express } from "express";
import {
  correctionSchema,
  formatTime,
  normalizeName,
  familyLinkError,
  type Change,
  type Correction,
  type HistoryEntry,
} from "@raices/shared";
import { FamilyConflict, lockFamily, recordedRelations } from "./store.ts";
import { claimStamp, evidenceKey, fingerprint } from "./evidence.ts";
import type { Sql, Row } from "./db.ts";

type RecordView = {
  table: string;
  id: string;
  label: string;
  sourceId?: string;
  fields: Record<string, string>;
  data: Row;
};
type Snapshot = Map<string, RecordView>;
const key = (table: string, id: string) => table + ":" + id;
const fail = () =>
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
async function snapshot(tx: Sql, family: string, lock = false) {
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

function diff(before: Snapshot, after: Snapshot) {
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
function replaceWords(from: string, to: string) {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])${escaped}(?![\\p{L}\\p{M}\\p{N}])`,
    "gu",
  );
  return (value: string) => value.replace(pattern, () => to);
}

function planReplacement(
  records: Snapshot,
  input: Extract<Correction, { action: "replace" }>,
  conflicts: Set<string>,
) {
  const t = input.target;
  const replace = replaceWords(input.from, input.to);
  const literal = input.kind === "transcription";
  const ids =
    t.scope === "selection"
      ? t.ids
      : t.scope === "conversation"
        ? [t.conversationId]
        : [];
  if (
    ids.some(
      (id) => records.get(key("conversations", id))?.data.status !== "ready",
    )
  )
    throw fail();
  if (t.scope === "fragment" && !records.has(key("segments", t.segmentId)))
    throw fail();
  if (t.scope === "person" && !records.has(key("people", t.personId)))
    throw fail();
  const selected = new Set(ids);
  for (const r of records.values()) {
    if (
      [
        "relationships",
        "audio_relationship_citations",
        "evidence_reviews",
      ].includes(r.table)
    )
      continue;
    if (
      t.scope === "fragment" &&
      !(
        (r.table === "segments" && r.id === t.segmentId) ||
        (r.table === "claims" && r.data.segment_id === t.segmentId)
      )
    )
      continue;
    if (
      t.scope === "person" &&
      !(
        (r.table === "people" && r.id === t.personId) ||
        ((r.table === "claims" || r.table === "document_claims") &&
          r.data.person_id === t.personId)
      )
    )
      continue;
    if (
      ids.length &&
      (!r.sourceId ||
        !selected.has(r.sourceId) ||
        r.table.startsWith("document"))
    )
      continue;
    for (const [field, value] of Object.entries(r.fields)) {
      if (field === "certainty") continue;
      if (
        !literal &&
        !["summary", "statement", "description", "place"].includes(field)
      )
        continue;
      if (field === "aliases") {
        const aliases: string[] = JSON.parse(value);
        const updated = aliases.map(replace);
        if (updated.some((n, i) => n !== aliases[i]))
          r.fields[field] = JSON.stringify(updated);
        continue;
      }
      const next = replace(value);
      if (value === next) continue;
      // For a person only edit a uniquely located, attributed quotation.
      // Never replace an unrelated homonym throughout a shared source.
      if (t.scope === "person" && field === "quote") {
        const segment = r.table === "claims";
        const source = records.get(
          segment
            ? key("segments", r.data.segment_id)
            : key("documents", r.data.document_id),
        );
        const col = segment ? "text" : "extracted_text";
        if (!source || !value || source.data[col].split(value).length !== 2) {
          conflicts.add(
            "Una cita de la persona no se puede localizar de forma única. Revisa su fragmento.",
          );
          continue;
        }
        source.fields[col] = source.fields[col].replace(value, () => next);
      }
      r.fields[field] = next;
    }
  }
}

function planClaim(
  records: Snapshot,
  input: Extract<Correction, { action: "claim" }>,
  conflicts: Set<string>,
) {
  const claim = records.get(key("claims", input.id));
  if (
    !claim ||
    claim.fields.quote !== input.previousQuote ||
    claim.fields.statement !== input.previousStatement
  )
    throw fail();
  if (claim.fields.quote !== input.quote) {
    const segment = records.get(key("segments", claim.data.segment_id));
    if (
      !segment ||
      !claim.fields.quote ||
      segment.fields.text.split(claim.fields.quote).length !== 2
    ) {
      conflicts.add(
        "La cita no se puede localizar de forma única. Selecciona el fragmento.",
      );
      return;
    }
    segment.fields.text = segment.fields.text.replace(
      claim.fields.quote,
      () => input.quote,
    );
    for (const r of records.values()) {
      if (
        r.table === "claims" &&
        r.data.segment_id === segment.id &&
        r.fields.quote === input.previousQuote
      )
        r.fields.quote = input.quote;
    }
  }
  claim.fields.statement = input.statement;
}

function conflictsFor(records: Snapshot, conflicts: Set<string>) {
  const people = [...records.values()].filter((r) => r.table === "people");
  for (const r of records.values()) {
    const f = r.fields;
    if (
      r.table === "people" &&
      f.name !== r.data.name &&
      people.some(
        (other) =>
          other.id !== r.id &&
          normalizeName(other.fields.name) === normalizeName(f.name),
      )
    )
      conflicts.add(
        "El cambio dejaría dos fichas con el mismo nombre. Revisa las identidades.",
      );
    if (
      (f.name?.length > 180 && f.name !== r.data.name) ||
      (f.title?.length > 180 && f.title !== r.data.title) ||
      (f.statement?.length > 2000 && f.statement !== r.data.statement) ||
      (f.quote?.length > 2000 && f.quote !== r.data.quote)
    )
      conflicts.add("Un nombre, título o dato supera la longitud permitida.");
    if (r.table !== "claims" && r.table !== "document_claims") continue;
    const audio = r.table === "claims";
    const source = records.get(
      audio
        ? key("segments", r.data.segment_id)
        : key("documents", r.data.document_id),
    );
    const field = audio ? "text" : "extracted_text";
    if (
      (f.quote !== r.data.quote ||
        source?.fields[field] !== source?.data[field]) &&
      !source?.fields[field]?.includes(f.quote)
    )
      conflicts.add(
        "La corrección dejaría una cita fuera de su fuente. Revisa las citas solapadas.",
      );
  }
}

async function currentVersion(tx: Sql, family: string): Promise<number> {
  return (
    await tx.all(
      "SELECT COALESCE(MAX(version),0) AS v FROM correction_history WHERE family_id=?",
      [family],
    )
  )[0].v;
}
async function record(
  tx: Sql,
  family: string,
  author: string,
  scope: HistoryEntry["scope"],
  reason: string,
  changes: Change[],
  undoOf?: number,
) {
  if (!changes.length) return;
  const version = (await currentVersion(tx, family)) + 1;
  await tx.all(
    "INSERT INTO correction_history (family_id,version,author_id,created_at,scope,reason,changes,undo_of) VALUES(?,?,?,?,?,?,?,?)",
    [
      family,
      version,
      author,
      new Date().toISOString(),
      scope,
      reason,
      JSON.stringify(changes),
      undoOf ?? null,
    ],
  );
}

// Keep existing clients' direct edits in the same journal.
export async function journal<T>(
  tx: Sql,
  family: string,
  author: string,
  scope: HistoryEntry["scope"],
  reason: string,
  work: () => Promise<T>,
) {
  await lockFamily(tx, family);
  const before = await snapshot(tx, family, true);
  const result = await work();
  await record(
    tx,
    family,
    author,
    scope,
    reason,
    diff(before, await snapshot(tx, family)),
  );
  return result;
}

async function inverse(
  tx: Sql,
  family: string,
  version: number,
  records: Snapshot,
  conflicts: Set<string>,
) {
  const [entry] = await tx.all(
    "SELECT * FROM correction_history WHERE family_id=? AND version=?",
    [family, version],
  );
  if (!entry || entry.undo_of) throw fail();
  const changes: Change[] = JSON.parse(entry.changes);
  const newer = await tx.all(
    "SELECT changes,undo_of FROM correction_history WHERE family_id=? AND version>?",
    [family, version],
  );
  if (newer.some((r) => r.undo_of === version)) throw fail();
  const touched = new Set<string>();
  for (const row of newer)
    for (const d of JSON.parse(row.changes) as Change[]) {
      touched.add(key(d.table, d.id) + ":" + d.field);
      // A later review may confirm the exact text that would be undone.
      if (d.table === "claims" || d.table === "document_claims")
        touched.add(key(d.table, d.id));
      if (d.table === "evidence_reviews") {
        const [kind, id] = d.id.split(":");
        touched.add(key(kind === "audio" ? "claims" : "document_claims", id));
      }
    }
  for (const change of changes) {
    const k = key(change.table, change.id);
    const r = records.get(k);
    if (
      !r ||
      r.fields[change.field] !== change.after ||
      touched.has(k) ||
      touched.has(k + ":" + change.field)
    ) {
      conflicts.add(
        "Hay modificaciones posteriores o registros retirados. No se puede revertir esta versión completa.",
      );
      continue;
    }
    if (change.field === "type") {
      const links = await recordedRelations(tx, family, true);
      const link = links.find((l) => l.id === r.id);
      if (
        !link ||
        familyLinkError(
          links.filter((l) => l.id !== r.id),
          { ...link, type: change.before },
        )
      )
        conflicts.add(
          "El parentesco anterior entra en conflicto con el árbol actual.",
        );
    }
    r.fields[change.field] = change.before;
  }
}

async function prepare(
  tx: Sql,
  family: string,
  input: Correction,
  author: string,
  apply: boolean,
) {
  const before = await snapshot(tx, family, apply);
  const records: Snapshot = new Map(
    [...before].map(([k, r]) => [k, { ...r, fields: { ...r.fields } }]),
  );
  const conflicts = new Set<string>();
  if (input.action === "undo")
    await inverse(tx, family, input.version, records, conflicts);
  if (input.action === "replace") planReplacement(records, input, conflicts);
  if (input.action === "claim") planClaim(records, input, conflicts);
  if (input.action === "evidence") {
    const row = records.get(
      key("evidence_reviews", evidenceKey(input.kind, input.id)),
    );
    if (!row) throw fail();
    const c = row.data;
    if (input.note.review === "supported" && c.certainty === "contradictory")
      conflicts.add(
        "Resuelve la contradicción antes de dar el dato por revisado.",
      );
    if (
      input.note.fact &&
      input.note.review === "supported" &&
      !input.note.origin
    )
      conflicts.add(
        "Identifica la procedencia común antes de comparar fuentes.",
      );
    row.fields.annotation = JSON.stringify({
      ...input.note,
      stamp: claimStamp(c.statement, c.quote, c.person_id),
    });
  }
  if (input.action === "replace" || input.action === "claim") {
    for (const r of records.values()) {
      if (
        r.table === "claims" &&
        (r.fields.statement !== r.data.statement ||
          r.fields.quote !== r.data.quote) &&
        r.fields.certainty === "confirmed"
      )
        r.fields.certainty = "pending";
    }
  }
  conflictsFor(records, conflicts);
  const changes = diff(before, records);
  for (const change of changes) {
    if (!change.sourceId) continue;
    const parent =
      records.get(key("conversations", change.sourceId)) ??
      records.get(key("documents", change.sourceId));
    if (parent && parent.data.status !== "ready")
      conflicts.add("Hay fuentes aún sin procesar. Espera a que estén listas.");
  }
  if (!changes.length)
    conflicts.add("No hay cambios en el alcance seleccionado.");
  const version = await currentVersion(tx, family);
  const token = fingerprint([family, author, version, input, changes]);
  return { changes, version, conflicts: [...conflicts], token };
}

async function persist(tx: Sql, family: string, changes: Change[]) {
  for (const d of changes) {
    if (d.table === "evidence_reviews") {
      const [kind, id] = d.id.split(":");
      await tx.all(
        "INSERT INTO evidence_reviews(id,family_id,audio_claim,document_claim,annotation) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET annotation=excluded.annotation WHERE evidence_reviews.family_id=excluded.family_id",
        [
          d.id,
          family,
          kind === "audio" ? id : null,
          kind === "document" ? id : null,
          d.after,
        ],
      );
    } else {
      // Table and field both come from the server's projection, never the request.
      const rows = await tx.all(
        `UPDATE ${d.table} SET ${d.field}=? WHERE id=? AND ${d.field}=? RETURNING id`,
        [d.after, d.id, d.before],
      );
      if (!rows.length) throw fail();
    }
  }
}

export function correctionRoutes(app: Express, db: Sql) {
  app.post("/corrections/preview", async (req, res) => {
    const input = correctionSchema.parse(req.body);
    res.json(
      await db.transaction((tx) =>
        prepare(tx, res.locals.familyId, input, res.locals.userId, false),
      ),
    );
  });
  app.post("/corrections/apply", async (req, res) => {
    const { input, token, reason } = z
      .object({
        input: correctionSchema,
        token: z.string().length(64),
        reason: z.string().trim().min(1).max(400),
      })
      .parse(req.body);
    const { familyId: family, userId: author } = res.locals;
    await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      const plan = await prepare(tx, family, input, author, true);
      if (token !== plan.token) throw fail();
      if (plan.conflicts.length)
        throw new FamilyConflict(plan.conflicts.join(" "));
      await persist(tx, family, plan.changes);
      await record(
        tx,
        family,
        author,
        input.action === "replace" ? input.target.scope : input.action,
        reason,
        plan.changes,
        input.action === "undo" ? input.version : undefined,
      );
    });
    res.json({ ok: true });
  });
  app.get("/corrections/history", async (_req, res) => {
    const rows = await db.all(
      "SELECT h.*,u.username FROM correction_history h LEFT JOIN app_users u ON CAST(u.id AS TEXT)=h.author_id WHERE h.family_id=? ORDER BY version DESC",
      [res.locals.familyId],
    );
    const undone = new Set(rows.map((r) => r.undo_of));
    res.json(
      rows.map((r) => ({
        version: r.version,
        scope: r.scope,
        author: r.username ?? r.author_id,
        createdAt: r.created_at,
        reason: r.reason,
        changes: JSON.parse(r.changes),
        undoOf: r.undo_of,
        undone: undone.has(r.version),
      })),
    );
  });
}

// An explicit deletion must not leave the deleted transcript in a diff.
export async function redactHistory(tx: Sql, family: string, sourceId: string) {
  const rows = await tx.all(
    "SELECT version,changes FROM correction_history WHERE family_id=?",
    [family],
  );
  for (const r of rows) {
    const changes: Change[] = JSON.parse(r.changes);
    if (changes.some((d) => d.sourceId === sourceId))
      await tx.all(
        "UPDATE correction_history SET changes='[]',reason=? WHERE family_id=? AND version=?",
        ["Detalle retirado al eliminar la fuente", family, r.version],
      );
  }
}
