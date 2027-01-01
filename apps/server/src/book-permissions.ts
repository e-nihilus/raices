import { z } from "zod";
import type { Sql } from "./db.ts";

export const bookPermissions = z
  .array(
    z
      .object({
        kind: z.enum(["audio", "document"]),
        id: z.uuid(),
        revision: z.number().int().nonnegative().nullable(),
      })
      .strict(),
  )
  .min(1)
  .max(500);

export class BookConflict extends Error {}

// Only promote archive items. A missing permission is distinct from revision zero.
export async function authorizeBook(
  db: Sql,
  family: string,
  user: string,
  items: z.infer<typeof bookPermissions>,
) {
  const groups = new Map<string, typeof items>();
  const seen = new Set<string>();
  for (const item of items) {
    const key = item.kind + ":" + item.id;
    if (seen.has(key)) throw new BookConflict();
    seen.add(key);
    const group = item.kind + ":" + item.revision;
    const batch = groups.get(group) ?? [];
    batch.push(item);
    groups.set(group, batch);
  }
  await db.transaction(async (tx) => {
    for (const group of groups.values()) {
      const { kind, revision } = group[0];
      const table = kind === "audio" ? "conversations" : "documents";
      const column = kind === "audio" ? "conversation_id" : "document_id";
      const ids = group.map((i) => i.id);
      const ready = `SELECT id FROM ${table} WHERE family_id=? AND status='ready' AND id IN (${ids.map(() => "?").join(",")})`;
      const changed =
        revision === null
          ? await tx.all(
              `INSERT INTO media_permissions(id,${column},manager,revision,policy)
          SELECT '${kind}:' || id,id,?,1,'include' FROM (${ready}) AS pieces WHERE 1=1
          ON CONFLICT DO NOTHING RETURNING id`,
              [user, family, ...ids],
            )
          : await tx.all(
              `UPDATE media_permissions SET policy='include',revision=revision+1
          WHERE manager=? AND policy='archive' AND revision=? AND ${column} IN (${ready}) RETURNING id`,
              [user, revision, family, ...ids],
            );
      if (changed.length !== ids.length) throw new BookConflict();
    }
  });
}
