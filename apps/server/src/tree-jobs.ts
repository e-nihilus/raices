import { randomUUID } from "node:crypto";
import type { Sql } from "./db.ts";
import { lockFamily, scheduleTree } from "./store.ts";
import { type Proposal } from "./tree-sources.ts";
const active = "status IN ('queued','running')";
export async function queueRebuild(db: Sql, family: string) {
  await db.transaction(async (tx) => {
    await lockFamily(tx, family);
    if (
      (
        await tx.all(
          `SELECT 1 FROM tree_rebuilds WHERE ${active} AND conversation_id IN (SELECT id FROM conversations WHERE family_id=?) LIMIT 1`,
          [family],
        )
      ).length
    )
      return;
    await scheduleTree(tx, family, true);
  });
}

export async function claimFamily(db: Sql) {
  return db.transaction(async (tx) => {
    const now = new Date().toISOString();
    const [next] = await tx.all(
      `SELECT j.token,c.family_id FROM tree_rebuilds j JOIN conversations c ON c.id=j.conversation_id WHERE j.status='queued' OR (j.status='running' AND j.lease_until<?) ORDER BY c.created_at,c.id LIMIT 1`,
      [now],
    );
    if (!next) return;
    await lockFamily(tx, next.family_id);
    const full = !next.token.startsWith("auto:");
    const token = (full ? "full:" : "auto:") + randomUUID();
    const jobs = await tx.all(
      `UPDATE tree_rebuilds SET status='running',token=?,lease_until=?
    WHERE token=? AND (status='queued' OR (status='running' AND lease_until<?))
    AND conversation_id IN (SELECT id FROM conversations WHERE family_id=?)
    RETURNING conversation_id,fingerprint,proposals`,
      [
        token,
        new Date(Date.now() + 1800000).toISOString(),
        next.token,
        now,
        next.family_id,
      ],
    );
    if (jobs.length)
      return { jobs, token, full, family: next.family_id as string };
  });
}

export type RebuildRun = NonNullable<Awaited<ReturnType<typeof claimFamily>>>;
export type RebuildOutputs = Map<
  string,
  { stamp: string; items: Proposal[]; failed: boolean }
>;

export async function publishRebuild(
  db: Sql,
  { family, token, jobs }: RebuildRun,
  outputs: RebuildOutputs,
) {
  await db.transaction(async (tx) => {
    await lockFamily(tx, family);
    const active = await tx.all(
      "SELECT conversation_id FROM tree_rebuilds WHERE token=? AND status='running'",
      [token],
    );
    if (active.length !== jobs.length) return;
    for (const [id, output] of outputs) {
      await tx.all(
        "UPDATE tree_rebuilds SET status=?,proposals=?,fingerprint=?,lease_until=NULL WHERE conversation_id=? AND token=?",
        [
          output.failed ? "failed" : "done",
          JSON.stringify(output.items),
          output.stamp,
          id,
          token,
        ],
      );
    }
  });
}

// Remove cross-source excerpts from surviving rows before deleting a recording.
// Supersede any worker still holding that transcript in memory.
export async function forgetTreeSource(tx: Sql, family: string, id: string) {
  const rows = await tx.all(
    "SELECT j.* FROM tree_rebuilds j JOIN conversations c ON c.id=j.conversation_id WHERE c.family_id=?",
    [family],
  );
  for (const row of rows) {
    const items: Proposal[] = JSON.parse(row.proposals);
    const remaining = items.filter(
      (item) => !item.citations?.some((ref) => ref.conversationId === id),
    );
    if (remaining.length !== items.length)
      await tx.all(
        "UPDATE tree_rebuilds SET proposals=? WHERE conversation_id=?",
        [JSON.stringify(remaining), row.conversation_id],
      );
  }
  if (rows.some((r) => r.status === "running" || r.status === "queued"))
    await scheduleTree(tx, family);
}
