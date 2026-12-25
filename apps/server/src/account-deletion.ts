import type { Sql } from "./db.ts";
import { lockFamily } from "./store.ts";
import { deleteAudio } from "./audio.ts";
import { deleteDocumentFile } from "./documents.ts";

// Called inside the authenticated transaction. Storage paths survive a
// crash between committing deletion and removing the corresponding objects.
export async function eraseAccount(tx: Sql, user: string) {
  const memberships = await tx.all(
    "SELECT family_id FROM app_family_members WHERE user_id=? ORDER BY family_id",
    [user],
  );
  for (const { family_id: family } of memberships) {
    await lockFamily(tx, family);
    if (process.env.DATABASE_URL)
      await tx.all("SELECT id FROM families WHERE id=? FOR UPDATE", [family]);
    const others = await tx.all(
      "SELECT 1 FROM app_family_members WHERE family_id=? AND user_id<>? UNION ALL SELECT 1 FROM family_members WHERE family_id=?",
      [family, user, family],
    );
    if (others.length) continue;
    const files = await tx.all(
      `SELECT 'audio' AS kind,audio_path AS path FROM conversations WHERE family_id=?
     UNION SELECT 'audio',i.audio_path FROM interview_originals i JOIN conversations c ON c.id=i.conversation_id WHERE c.family_id=?
     UNION SELECT 'document',storage_path FROM documents WHERE family_id=?`,
      [family, family, family],
    );
    for (const { kind, path } of files) {
      if (
        !path.startsWith(family + "/") ||
        !/^[-a-zA-Z0-9_.]+$/.test(path.slice(family.length + 1)) ||
        path.includes("..")
      )
        throw Error("Ruta de archivo no válida");
      await tx.all(
        "INSERT INTO account_file_cleanup(kind,path,retry_at) VALUES(?,?,?) ON CONFLICT(kind,path) DO NOTHING",
        [kind, path, new Date().toISOString()],
      );
    }
    await tx.all("DELETE FROM families WHERE id=?", [family]);
  }
  await tx.all("DELETE FROM private_stories WHERE user_id=?", [user]);
  await tx.all("DELETE FROM family_reference_people WHERE user_id=?", [user]);
  await tx.all("DELETE FROM voice_tree_sessions WHERE user_id=?", [user]);
  await tx.all("DELETE FROM legacy_collections WHERE manager=?", [user]);
  await tx.all("UPDATE legacy_collections SET delegate=NULL WHERE delegate=?", [
    user,
  ]);
  await tx.all("DELETE FROM app_users WHERE id=?", [user]);
}

export async function cleanAccountFiles(db: Sql) {
  const due = await db.all(
    "SELECT kind,path FROM account_file_cleanup WHERE retry_at<=? ORDER BY retry_at LIMIT 30",
    [new Date().toISOString()],
  );
  for (const { kind, path } of due) {
    try {
      if (kind === "audio") await deleteAudio(path);
      else await deleteDocumentFile(path);
      await db.all("DELETE FROM account_file_cleanup WHERE kind=? AND path=?", [
        kind,
        path,
      ]);
    } catch {
      await db.all(
        "UPDATE account_file_cleanup SET retry_at=? WHERE kind=? AND path=?",
        [new Date(Date.now() + 300000).toISOString(), kind, path],
      );
    }
  }
}
