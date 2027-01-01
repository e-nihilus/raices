import type { Row, Sql } from "./db.ts";
import { captureDetections } from "./detections.ts";
import { libraryRows } from "./library-rows.ts";

async function restoreProposals(db: Sql, familyId: string) {
  // Restore archived proposals only when the review-aware server is running.
  await db.transaction(async (tx) => {
    const archives = await tx.all(
      `SELECT a.* FROM document_review_archives a JOIN documents d ON d.id=a.document_id WHERE d.family_id=?${process.env.DATABASE_URL ? " FOR UPDATE OF a" : ""}`,
      [familyId],
    );
    const tables = [
      "people",
      "document_people",
      "document_claims",
      "document_relationships",
      "document_events",
      "document_event_people",
      "document_event_claims",
    ] as const;
    for (const archive of archives) {
      const payload = JSON.parse(archive.payload) as Record<string, Row[]>;
      for (const table of tables)
        for (const row of payload[table] || []) {
          const columns = Object.keys(row);
          if (!columns.every((column) => /^[a-z_]+$/.test(column)))
            throw new Error("Archivo de revisión inválido");
          await tx.all(
            `INSERT INTO ${table} (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")}) ON CONFLICT DO NOTHING`,
            Object.values(row),
          );
          if (table === "people")
            await tx.all(
              "INSERT INTO document_pending_people(person_id) VALUES(?) ON CONFLICT DO NOTHING",
              [row.id],
            );
        }
      await captureDetections(tx, archive.document_id);
      await tx.all("DELETE FROM document_review_archives WHERE document_id=?", [
        archive.document_id,
      ]);
    }
  });
}

export async function readLibraryRows(
  db: Sql,
  familyId: string,
  userId?: string,
) {
  await restoreProposals(db, familyId);
  const conversations = await db.all(
    "SELECT c.*,EXISTS(SELECT 1 FROM audio_progress ap WHERE ap.conversation_id=c.id) AS has_progress,(SELECT COUNT(*) FROM interview_originals i WHERE i.conversation_id=c.id) AS original_count,(SELECT report FROM interview_comparisons r WHERE r.conversation_id=c.id) AS comparison FROM conversations c WHERE c.family_id=? ORDER BY created_at DESC",
    [familyId],
  );
  const personRows = await db.all(
    "SELECT p.*, ai.details AS alias_details, g.gender AS gender_override, CAST(b.birth_date AS TEXT) AS birth_date FROM people p LEFT JOIN person_alias_info ai ON ai.person_id=p.id LEFT JOIN person_genders g ON g.person_id=p.id LEFT JOIN person_birthdays b ON b.person_id=p.id WHERE p.family_id=? ORDER BY p.name",
    [familyId],
  );
  const pendingRows = await db.all(
    "SELECT cpp.person_id,cpp.conversation_id FROM conversation_pending_people cpp JOIN people p ON p.id=cpp.person_id WHERE p.family_id=?",
    [familyId],
  );
  const audioRows = await db.all(
    "SELECT * FROM audio_relationship_assertions WHERE family_id=?",
    [familyId],
  );
  const manualRows = await db.all(
    "SELECT * FROM manual_relationships WHERE family_id=?",
    [familyId],
  );
  const documentPersonRows = await db.all(
    "SELECT dp.person_id FROM document_pending_people dp JOIN people p ON p.id=dp.person_id WHERE p.family_id=?",
    [familyId],
  );
  const explicitReference = userId
    ? (
        await db.all(
          "SELECT person_id FROM family_reference_people WHERE family_id=? AND user_id=?",
          [familyId, userId],
        )
      )[0]?.person_id
    : null;
  const documents = await db.all(
    "SELECT d.*, ctx.author,ctx.approximate_date,ctx.perspective_id,o.extracted_text AS original, o.origin FROM documents d LEFT JOIN document_context ctx ON ctx.document_id=d.id LEFT JOIN source_documents o ON o.id=d.id WHERE d.family_id=? ORDER BY d.created_at DESC",
    [familyId],
  );
  const rows = await libraryRows(
    db,
    familyId,
    conversations.length,
    documents.length,
  );
  const [account] = userId
    ? await db.all(
        "SELECT u.username,p.first_name,p.surname1,p.surname2 FROM app_users u LEFT JOIN account_profiles p ON p.user_id=u.id WHERE u.id=?",
        [userId],
      )
    : [];
  const passages = await db.all(
    `SELECT p.* FROM document_passages p
    JOIN document_claims c ON p.claim_id=c.id JOIN documents d ON c.document_id=d.id WHERE d.family_id=?`,
    [familyId],
  );
  const files = await db.all(
    "SELECT f.* FROM document_fingerprints f JOIN documents d ON f.document_id=d.id WHERE d.family_id=?",
    [familyId],
  );
  const permissions = userId
    ? await db.all(
        `SELECT m.* FROM media_permissions m
      LEFT JOIN documents d ON d.id=m.document_id LEFT JOIN conversations c ON c.id=m.conversation_id
      WHERE d.family_id=? OR c.family_id=?`,
        [familyId, familyId],
      )
    : [];

  return {
    userId,
    conversations,
    personRows,
    pendingRows,
    audioRows,
    manualRows,
    documentPersonRows,
    explicitReference,
    documents,
    rows,
    account,
    passages,
    files,
    permissions,
  };
}
export type LibraryRows = Awaited<ReturnType<typeof readLibraryRows>>;
