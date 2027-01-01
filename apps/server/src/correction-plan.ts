import { normalizeName, type Correction } from "@raices/shared";
import type { Sql } from "./db.ts";
import { claimStamp, evidenceKey, fingerprint } from "./evidence.ts";

import { currentVersion, inverse } from "./correction-history.ts";
import {
  diff,
  fail,
  key,
  snapshot,
  type Snapshot,
} from "./correction-snapshot.ts";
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

export async function prepareCorrection(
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
