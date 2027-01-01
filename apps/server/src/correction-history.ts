import {
  familyLinkError,
  type Change,
  type HistoryEntry,
} from "@raices/shared";
import type { Sql } from "./db.ts";
import { lockFamily, recordedRelations } from "./store.ts";

import {
  diff,
  fail,
  key,
  snapshot,
  type Snapshot,
} from "./correction-snapshot.ts";
export async function currentVersion(tx: Sql, family: string): Promise<number> {
  return (
    await tx.all(
      "SELECT COALESCE(MAX(version),0) AS v FROM correction_history WHERE family_id=?",
      [family],
    )
  )[0].v;
}
export async function record(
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

export async function inverse(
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

export async function correctionHistory(db: Sql, family: string) {
  const rows = await db.all(
    "SELECT h.*,u.username FROM correction_history h LEFT JOIN app_users u ON CAST(u.id AS TEXT)=h.author_id WHERE h.family_id=? ORDER BY version DESC",
    [family],
  );
  const undone = new Set(rows.map((r) => r.undo_of));
  return rows.map((r) => ({
    version: r.version,
    scope: r.scope,
    author: r.username ?? r.author_id,
    createdAt: r.created_at,
    reason: r.reason,
    changes: JSON.parse(r.changes),
    undoOf: r.undo_of,
    undone: undone.has(r.version),
  }));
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
