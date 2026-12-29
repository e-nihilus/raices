import { stat } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { Express } from "express";
import type { ArchiveFile } from "@raices/shared";
import { dataDir, type Sql } from "./db.ts";
import { readDocumentFile } from "./documents.ts";
import { cloud, readAudio } from "./audio.ts";
import { archiveExport } from "./media.ts";
import { library } from "./store.ts";
import { decodePreferences } from "./preferences.ts";

const validPath = (family: string, path: string) =>
  path.startsWith(family + "/") &&
  /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/.test(path);
async function inventory(db: Sql, family: string) {
  const rows = await db.all(
    `
 SELECT 'audio' AS kind,c.id AS id,c.audio_path AS path,c.mime_type AS mime,NULL AS ordinal,m.policy,m.revision
 FROM conversations c LEFT JOIN media_permissions m ON m.conversation_id=c.id WHERE c.family_id=? AND c.keep_audio=1
 UNION ALL
 SELECT 'answer',c.id,o.audio_path,o.mime_type,o.position,m.policy,m.revision
 FROM interview_originals o JOIN conversations c ON o.conversation_id=c.id LEFT JOIN media_permissions m ON m.conversation_id=c.id WHERE c.family_id=? AND c.keep_audio=1
 UNION ALL
 SELECT 'document',d.id,d.storage_path,d.mime_type,NULL,m.policy,m.revision
 FROM documents d LEFT JOIN media_permissions m ON m.document_id=d.id WHERE d.family_id=?
 ORDER BY kind,id,ordinal`,
    [family, family, family],
  );
  const stamp = createHash("sha256")
    .update(JSON.stringify([family, rows]))
    .digest("hex");
  const sizes = new Map<string, number>();
  if (cloud && process.env.DATABASE_URL) {
    const metadata = await db.all(
      "SELECT bucket_id,name,metadata->>'size' AS bytes FROM storage.objects WHERE bucket_id IN ('family-audio','family-documents') AND split_part(name,'/',1)=?",
      [family],
    );
    for (const row of metadata)
      sizes.set(row.bucket_id + ":" + row.name, Number(row.bytes));
  }
  const files: ArchiveFile[] = [];
  for (const row of rows) {
    const dir = row.kind === "document" ? "documents" : "audio";
    const valid = validPath(family, row.path);
    let size;
    if (valid) {
      if (cloud) size = sizes.get("family-" + dir + ":" + row.path);
      else
        size = await stat(join(dataDir, dir, row.path))
          .then((s) => (s.isFile() ? s.size : null))
          .catch(() => null);
    }
    files.push({
      kind: row.kind,
      id: row.id,
      mime: row.mime,
      position: row.ordinal ?? undefined,
      size: size && Number.isSafeInteger(size) && size > 0 ? size : null,
      excluded: row.policy === "exclude",
    });
  }
  return { files, stamp };
}
export function storageRoutes(app: Express, db: Sql) {
  app.get("/export/file/:kind/:id", async (req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const { id, kind } = req.params;
    const doc = kind === "document",
      answer = kind === "answer";
    if (!doc && !answer && kind !== "audio") return res.sendStatus(404);
    const position = Number(req.query.position);
    if (answer && (!Number.isSafeInteger(position) || position < 1))
      return res.sendStatus(400);
    const family = res.locals.familyId;
    const file = async () => {
      const [row] = await db.all(
        doc
          ? "SELECT d.storage_path AS path FROM documents d LEFT JOIN media_permissions m ON m.document_id=d.id WHERE d.family_id=? AND d.id=? AND COALESCE(m.policy,'archive')<>'exclude'"
          : `SELECT ${answer ? "o" : "c"}.audio_path AS path FROM conversations c ${answer ? "JOIN interview_originals o ON o.conversation_id=c.id" : ""} LEFT JOIN media_permissions m ON m.conversation_id=c.id WHERE c.family_id=? AND c.keep_audio=1 AND c.id=? AND COALESCE(m.policy,'archive')<>'exclude' ${answer ? "AND o.position=?" : ""}`,
        answer ? [family, id, position] : [family, id],
      );
      return row?.path;
    };
    const path = await file();
    if (!path || !validPath(family, path)) return res.sendStatus(404);
    const bytes = await (doc ? readDocumentFile(path) : readAudio(path));
    if ((await file()) !== path) return res.sendStatus(409);
    res
      .set("Cache-Control", "private, no-store")
      .type("application/octet-stream")
      .send(bytes);
  });
  app.get("/storage", async (_req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    res
      .set("Cache-Control", "private, no-store")
      .json(await inventory(db, res.locals.familyId));
  });
  app.get("/export/complete", async (_req, res) => {
    if (!res.locals.account) return res.sendStatus(403);
    const { familyId: family, userId: user } = res.locals;
    res.set("Cache-Control", "private, no-store");
    const { files, stamp } = await inventory(db, family);
    const allowed = files.filter((f) => !f.excluded);
    const data = await library(db, family, user);
    const pieces = [...data.conversations.filter(c=>c.audioAvailable!==false), ...(data.documents ?? [])];
    const permitted = new Set(
      pieces
        .filter((p) => p.media?.policy !== "exclude")
        .map((p) => ("segments" in p ? "audio" : "document") + ":" + p.id),
    );
    const primary = allowed.filter((f) => f.kind !== "answer");
    if (
      pieces.length !== files.filter((f) => f.kind !== "answer").length ||
      primary.length !== permitted.size ||
      primary.some((f) => !permitted.has(f.kind + ":" + f.id))
    )
      return res
        .status(409)
        .json({ error: "El archivo ha cambiado. Vuelve a exportar." });
    const [profile] = await db.all(
      "SELECT first_name,surname1,surname2,discoverable FROM account_profiles WHERE user_id=?",
      [user],
    );
    const [avatar] = await db.all(
      "SELECT jpeg FROM account_avatars WHERE user_id=?",
      [user],
    );
    const [prefs] = await db.all(
      "SELECT * FROM account_preferences WHERE user_id=?",
      [user],
    );
    const [identity] = await db.all(
      "SELECT email FROM account_identities WHERE user_id=?",
      [user],
    );
    const links = allowed.map((f) => ({
      ...f,
      url:
        "/export/file/" +
        f.kind +
        "/" +
        encodeURIComponent(f.id) +
        (f.position ? "?position=" + f.position : ""),
    }));
    res.json({
      stamp,
      files: links,
      excluded: pieces.length - primary.length,
      data: { ...archiveExport(data), exportedAt: new Date().toISOString() },
      account: {
        username: res.locals.account.username,
        email: identity?.email,
        profile,
        avatarJpegBase64: avatar?.jpeg,
        preferences: decodePreferences(prefs),
      },
    });
  });
}
