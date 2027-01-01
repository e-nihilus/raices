import { saveAliasInfo } from "./alias-info.ts";
import { type Change, type Correction } from "@raices/shared";
import type { Sql } from "./db.ts";
import { FamilyConflict, lockFamily } from "./store.ts";

import { record } from "./correction-history.ts";
import { prepareCorrection } from "./correction-plan.ts";
import { fail } from "./correction-snapshot.ts";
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
      if (d.table === "people" && d.field === "aliases")
        await saveAliasInfo(
          tx,
          d.id,
          JSON.parse(d.after),
          "manual",
          JSON.parse(d.before),
        );
    }
  }
}

// Recheck the preview under the family lock. Edits and history must commit together.
export async function applyCorrection(
  db: Sql,
  family: string,
  author: string,
  input: Correction,
  token: string,
  reason: string,
) {
  await db.transaction(async (tx) => {
    await lockFamily(tx, family);
    const plan = await prepareCorrection(tx, family, input, author, true);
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
}
