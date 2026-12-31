import { createHash } from "node:crypto";
import { activeStatus, type Library, type StatusRequest } from "@raices/shared";
import type { Sql } from "./db.ts";

// The stage can change independently of the warning or media policy. A revision
// change requires a fresh authorized snapshot, without exposing error text here.
function revision(
  error: string | null,
  media: number | null,
  temporary: boolean,
) {
  return createHash("sha256")
    .update(JSON.stringify([error, media, temporary]))
    .digest("base64url");
}

export function withProcessingRevisions(data: Library) {
  for (const item of [...data.conversations, ...(data.documents ?? [])]) {
    if (activeStatus(item.status)) {
      item.processingRevision = revision(
        item.error,
        item.media?.revision ?? null,
        "audioAvailable" in item && item.audioAvailable === false,
      );
    }
  }
  return data;
}

export async function processingStatuses(
  db: Sql,
  family: string,
  items: StatusRequest,
) {
  const result = [];
  for (const kind of ["audio", "document"] as const) {
    const ids = items
      .filter((item) => item.kind === kind)
      .map((item) => item.id);
    if (!ids.length) continue;
    const audio = kind === "audio";
    const rows = await db.all(
      `SELECT p.id, p.status, p.error, m.revision, ${audio ? "p.keep_audio" : "1"} AS retained
       FROM ${audio ? "conversations" : "documents"} p
       LEFT JOIN media_permissions m ON m.${audio ? "conversation_id" : "document_id"} = p.id
       WHERE p.family_id = ? AND p.id IN (${ids.map(() => "?").join(",")})`,
      [family, ...ids],
    );
    for (const row of rows)
      result.push({
        kind,
        id: row.id,
        status: row.status,
        revision: revision(row.error, row.revision, !row.retained),
      });
  }
  return result;
}
