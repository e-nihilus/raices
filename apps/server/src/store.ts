import { randomUUID } from "node:crypto";
import {
  normalizeName,
  type Library,
  type Person,
  type Segment,
  type Extraction,
} from "@raices/shared";
import type { Sql, Row } from "./db.ts";
export const json = (value: unknown) => JSON.stringify(value);
const parse = (value: string) => JSON.parse(value);
export const personFrom = (p: Row): Person => ({
  id: p.id,
  name: p.name,
  aliases: parse(p.aliases),
  candidateIds: parse(p.candidate_ids),
});
export async function ensureFamily(
  db: Sql,
  userId: string,
  accountType: "legacy" | "app" = "legacy",
) {
  return db.transaction(async (tx) => {
    // PostgreSQL advisory lock prevents parallel first requests creating duplicate spaces.
    if (process.env.DATABASE_URL)
      await tx.all("SELECT pg_advisory_xact_lock(hashtext(?))", [userId]);
    const membership =
      accountType === "app" ? "app_family_members" : "family_members";
    const rows = await tx.all(
      `SELECT f.* FROM families f JOIN ${membership} m ON m.family_id=f.id WHERE m.user_id=? ORDER BY f.created_at LIMIT 1`,
      [userId],
    );
    if (rows[0]) return rows[0].id as string;
    const id = randomUUID();
    await tx.all("INSERT INTO families(id,name,created_at) VALUES(?,?,?)", [
      id,
      "Mi familia",
      new Date().toISOString(),
    ]);
    await tx.all(`INSERT INTO ${membership}(family_id,user_id) VALUES(?,?)`, [
      id,
      userId,
    ]);
    return id;
  });
}
export async function library(db: Sql, familyId: string): Promise<Library> {
  // Restore archived proposals only when the review-aware server is running.
  await db.transaction(async (tx) => {
    const archives = await tx.all(
      `SELECT a.* FROM document_review_archives a JOIN documents d ON d.id=a.document_id WHERE d.family_id=?${process.env.DATABASE_URL ? " FOR UPDATE OF a" : ""}`,
      [familyId],
    );
    const tables = ["people", "document_people", "document_claims", "document_relationships", "document_events", "document_event_people", "document_event_claims"] as const;
    for (const archive of archives) {
      const payload = JSON.parse(archive.payload) as Record<string, Row[]>;
      for (const table of tables) for (const row of payload[table] || []) {
        const columns = Object.keys(row);
        if (!columns.every((column) => /^[a-z_]+$/.test(column))) throw new Error("Archivo de revisión inválido");
        await tx.all(`INSERT INTO ${table} (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")}) ON CONFLICT DO NOTHING`, Object.values(row));
        if (table === "people") await tx.all("INSERT INTO document_pending_people(person_id) VALUES(?) ON CONFLICT DO NOTHING", [row.id]);
      }
      await tx.all("DELETE FROM document_review_archives WHERE document_id=?", [archive.document_id]);
    }
  });
  const conversations = await db.all(
    "SELECT * FROM conversations WHERE family_id=? ORDER BY created_at DESC",
    [familyId],
  );
  const people = (
    await db.all("SELECT * FROM people WHERE family_id=? ORDER BY name", [
      familyId,
    ])
  ).map(personFrom);
  const relationships = (
    await db.all("SELECT * FROM relationships WHERE family_id=?", [familyId])
  ).map((r) => ({
    id: r.id,
    fromId: r.person_a,
    toId: r.person_b,
    type: r.type,
    claimId: r.claim_id,
  }));
  const documentPersonRows = await db.all(
    "SELECT dp.person_id FROM document_pending_people dp JOIN people p ON p.id=dp.person_id WHERE p.family_id=?",
    [familyId],
  );
  const documentOnlyIds = new Set(documentPersonRows.map((row) => row.person_id));
  const visibleIds = new Set(people.filter((person) => !documentOnlyIds.has(person.id)).map((person) => person.id));
  for (const relation of relationships) {
    visibleIds.add(relation.fromId);
    visibleIds.add(relation.toId);
  }
  for (const row of await db.all("SELECT c.person_id FROM claims c JOIN conversations v ON v.id=c.conversation_id WHERE v.family_id=? AND c.person_id IS NOT NULL", [familyId])) visibleIds.add(row.person_id);
  for (const row of await db.all("SELECT ep.person_id FROM event_people ep JOIN events e ON e.id=ep.event_id JOIN conversations c ON c.id=e.conversation_id WHERE c.family_id=?", [familyId])) visibleIds.add(row.person_id);
  const result: Library = { people: [], conversations: [], relationships };
  result.documents = [];
  for (const d of await db.all(
    "SELECT * FROM documents WHERE family_id=? ORDER BY created_at DESC",
    [familyId],
  )) {
    const documentRelationships = (
      await db.all("SELECT * FROM document_relationships WHERE document_id=?", [
        d.id,
      ])
    ).map((r) => ({
      id: r.id,
      fromId: r.person_a,
      toId: r.person_b,
      type: r.type,
      claimId: r.claim_id,
      sourceDocumentId: d.id,
    }));
    const confirmedClaims = new Set((await db.all("SELECT id,person_id FROM document_claims WHERE document_id=? AND certainty='confirmed'", [d.id])).map((row) => {
      if (row.person_id) visibleIds.add(row.person_id);
      return row.id;
    }));
    for (const relation of documentRelationships) {
      if (!confirmedClaims.has(relation.claimId)) continue;
      result.relationships!.push(relation);
      visibleIds.add(relation.fromId);
      visibleIds.add(relation.toId);
    }
    const documentEvents = [];
    for (const event of await db.all(
      "SELECT * FROM document_events WHERE document_id=? ORDER BY year",
      [d.id],
    ))
      documentEvents.push({
        id: event.id,
        description: event.description,
        type: event.type,
        year: event.year,
        place: event.place,
        certainty: event.certainty,
        personIds: (
          await db.all(
            "SELECT person_id FROM document_event_people WHERE event_id=?",
            [event.id],
          )
        ).map((p) => p.person_id),
        claimIds: (
          await db.all(
            "SELECT claim_id FROM document_event_claims WHERE event_id=?",
            [event.id],
          )
        ).map((c) => c.claim_id),
      });
    result.documents.push({
      id: d.id,
      title: d.title,
      kind: d.kind,
      fileName: d.file_name,
      mimeType: d.mime_type,
      createdAt: d.created_at,
      status: d.status,
      summary: d.summary,
      text: d.extracted_text,
      error: d.error,
      personIds: (
        await db.all(
          "SELECT person_id FROM document_people WHERE document_id=?",
          [d.id],
        )
      ).map((p) => p.person_id),
      people: (await db.all("SELECT p.* FROM people p JOIN document_people dp ON dp.person_id=p.id WHERE dp.document_id=? ORDER BY p.name", [d.id])).map(personFrom),
      claims: (
        await db.all("SELECT * FROM document_claims WHERE document_id=?", [
          d.id,
        ])
      ).map((c) => ({
        id: c.id,
        personId: c.person_id,
        quote: c.quote,
        statement: c.statement,
        certainty: c.certainty,
      })),
      relationships: documentRelationships,
      events: documentEvents,
    });
  }
  result.people = people.filter((person) => visibleIds.has(person.id));
  for (const c of conversations) {
    const segments = (
      await db.all(
        "SELECT * FROM segments WHERE conversation_id=? ORDER BY start_time",
        [c.id],
      )
    ).map((s) => ({
      id: s.id,
      start: s.start_time,
      end: s.end_time,
      text: s.text,
      speaker: s.speaker,
    }));
    const claims = (
      await db.all("SELECT * FROM claims WHERE conversation_id=?", [c.id])
    ).map((x) => ({
      id: x.id,
      conversationId: c.id,
      personId: x.person_id,
      segmentId: x.segment_id,
      quote: x.quote,
      statement: x.statement,
      certainty: x.certainty,
    }));
    const events = [];
    for (const e of await db.all(
      "SELECT * FROM events WHERE conversation_id=? ORDER BY year",
      [c.id],
    )) {
      events.push({
        id: e.id,
        conversationId: c.id,
        description: e.description,
        type: e.type,
        year: e.year,
        place: e.place,
        certainty: e.certainty,
        personIds: (
          await db.all("SELECT person_id FROM event_people WHERE event_id=?", [
            e.id,
          ])
        ).map((x) => x.person_id),
        claimIds: (
          await db.all("SELECT claim_id FROM event_claims WHERE event_id=?", [
            e.id,
          ])
        ).map((x) => x.claim_id),
      });
    }
    result.conversations.push({
      id: c.id,
      title: c.title,
      createdAt: c.created_at,
      duration: c.duration,
      status: c.status,
      summary: c.summary,
      error: c.error,
      mimeType: c.mime_type,
      bookmarks: parse(c.bookmarks),
      segments,
      claims,
      events,
    });
  }
  return result;
}
export async function saveExtraction(
  db: Sql,
  conversationId: string,
  segments: Segment[],
  extraction: Extraction & { title?: string },
) {
  await db.transaction(async (tx) => {
    const [conversation] = await tx.all(
      "SELECT * FROM conversations WHERE id=?",
      [conversationId],
    );
    if (!conversation || conversation.status === "ready") return;
    const people = (
      await tx.all("SELECT * FROM people WHERE family_id=?", [
        conversation.family_id,
      ])
    ).map(personFrom);
    const personIds = new Map<string, string>();
    for (const item of extraction.people) {
      const name = normalizeName(item.name);
      const candidates = people.filter((person) =>
        [person.name, ...person.aliases].some((alias) => {
          const known = normalizeName(alias);
          return known === name || known.startsWith(`${name} `) || name.startsWith(`${known} `);
        }),
      );
      // Partial multiword names may identify an existing person only when unique.
      // Single names remain candidates for review, since relatives often share them.
      const match =
        candidates.length === 1 &&
        name.split(" ").length >= 2 &&
        [candidates[0].name, ...candidates[0].aliases].some((alias) => {
          const known = normalizeName(alias);
          return known === name || known.startsWith(`${name} `);
        })
          ? candidates[0]
          : null;
      const id = match?.id || randomUUID();
      personIds.set(item.key, id);
      if (!match) {
        await tx.all(
          "INSERT INTO people(id,family_id,name,aliases,candidate_ids) VALUES(?,?,?,?,?)",
          [
            id,
            conversation.family_id,
            item.name,
            json(item.aliases),
            json(candidates.map((p) => p.id)),
          ],
        );
        people.push({
          id,
          name: item.name,
          aliases: item.aliases,
          candidateIds: candidates.map((p) => p.id),
        });
      }
    }
    for (const s of segments)
      await tx.all(
        "INSERT INTO segments(id,conversation_id,start_time,end_time,text,speaker) VALUES(?,?,?,?,?,?)",
        [s.id, conversationId, s.start, s.end, s.text, s.speaker],
      );
    const claimIds = new Map<string, string>();
    for (const c of extraction.claims) {
      const id = randomUUID();
      claimIds.set(c.key, id);
      await tx.all(
        "INSERT INTO claims(id,conversation_id,person_id,segment_id,quote,statement,certainty) VALUES(?,?,?,?,?,?,?)",
        [
          id,
          conversationId,
          c.personKey ? personIds.get(c.personKey) : null,
          c.segmentId,
          c.quote,
          c.statement,
          c.certainty,
        ],
      );
    }
    for (const r of extraction.relationships) {
      if (personIds.get(r.fromKey) === personIds.get(r.toKey)) continue;
      await tx.all(
        "INSERT INTO relationships(id,family_id,person_a,person_b,type,claim_id) VALUES(?,?,?,?,?,?)",
        [
          randomUUID(),
          conversation.family_id,
          personIds.get(r.fromKey),
          personIds.get(r.toKey),
          r.type,
          claimIds.get(r.claimKey),
        ],
      );
    }
    for (const e of extraction.events) {
      const id = randomUUID();
      let certainty = e.certainty;
      if (e.year !== null) {
        const prior = await tx.all(
          "SELECT DISTINCT ev.*, ep.person_id FROM events ev JOIN event_people ep ON ep.event_id=ev.id JOIN conversations c ON c.id=ev.conversation_id WHERE c.family_id=? AND ev.year IS NOT NULL AND ev.year<>?",
          [conversation.family_id, e.year],
        );
        const involved = new Set(e.personKeys.map((key) => personIds.get(key)));
        const conflicts = prior.filter(
          (old) =>
            involved.has(old.person_id) &&
            normalizeName(old.type) === normalizeName(e.type) &&
            (["nacimiento", "fallecimiento"].includes(normalizeName(e.type)) ||
              (normalizeName(old.description) ===
                normalizeName(e.description) &&
                normalizeName(old.place || "") ===
                  normalizeName(e.place || ""))),
        );
        if (conflicts.length) {
          certainty = "contradictory";
          for (const old of conflicts)
            await tx.all(
              "UPDATE events SET certainty='contradictory' WHERE id=?",
              [old.id],
            );
        }
      }
      await tx.all(
        "INSERT INTO events(id,conversation_id,description,type,year,place,certainty) VALUES(?,?,?,?,?,?,?)",
        [id, conversationId, e.description, e.type, e.year, e.place, certainty],
      );
      for (const key of new Set(e.personKeys))
        await tx.all(
          "INSERT INTO event_people(event_id,person_id) VALUES(?,?)",
          [id, personIds.get(key)],
        );
      for (const key of new Set(e.claimKeys))
        await tx.all(
          "INSERT INTO event_claims(event_id,claim_id) VALUES(?,?)",
          [id, claimIds.get(key)],
        );
    }
    await tx.all(
      "UPDATE conversations SET status='ready', summary=?, error=NULL, extraction=?, title=CASE WHEN title='Una conversación familiar' AND ?<>'' THEN ? ELSE title END WHERE id=?",
      [extraction.summary, json(extraction), extraction.title?.trim().slice(0, 180) || "", extraction.title?.trim().slice(0, 180) || "", conversationId],
    );
    await tx.all(
      "UPDATE processing_jobs SET status='done', lease_until=NULL, error=NULL WHERE conversation_id=?",
      [conversationId],
    );
  });
}
export async function mergePeople(
  db: Sql,
  familyId: string,
  sourceId: string,
  targetId: string,
) {
  if (sourceId === targetId)
    throw new Error("No puedes fusionar una persona consigo misma");
  await db.transaction(async (tx) => {
    const rows = await tx.all(
      "SELECT * FROM people WHERE family_id=? AND id IN (?,?)",
      [familyId, sourceId, targetId],
    );
    const source = rows.find((x) => x.id === sourceId),
      target = rows.find((x) => x.id === targetId);
    if (!source || !target) throw new Error("Persona inexistente");
    await tx.all("UPDATE person_source_searches SET person_id=? WHERE person_id=? AND family_id=?", [targetId, sourceId, familyId]);
    await tx.all("UPDATE claims SET person_id=? WHERE person_id=?", [
      targetId,
      sourceId,
    ]);
    await tx.all("UPDATE relationships SET person_a=? WHERE person_a=?", [
      targetId,
      sourceId,
    ]);
    await tx.all("UPDATE relationships SET person_b=? WHERE person_b=?", [
      targetId,
      sourceId,
    ]);
    await tx.all("UPDATE document_claims SET person_id=? WHERE person_id=?", [
      targetId,
      sourceId,
    ]);
    await tx.all(
      "UPDATE document_relationships SET person_a=? WHERE person_a=?",
      [targetId, sourceId],
    );
    await tx.all(
      "UPDATE document_relationships SET person_b=? WHERE person_b=?",
      [targetId, sourceId],
    );
    await tx.all(
      "DELETE FROM document_relationships WHERE person_a=person_b AND family_id=?",
      [familyId],
    );
    for (const row of await tx.all(
      "SELECT document_id FROM document_people WHERE person_id=?",
      [sourceId],
    ))
      await tx.all(
        "INSERT INTO document_people(document_id,person_id) VALUES(?,?) ON CONFLICT DO NOTHING",
        [row.document_id, targetId],
      );
    await tx.all("DELETE FROM document_people WHERE person_id=?", [sourceId]);
    for (const row of await tx.all(
      "SELECT event_id FROM document_event_people WHERE person_id=?",
      [sourceId],
    ))
      await tx.all(
        "INSERT INTO document_event_people(event_id,person_id) VALUES(?,?) ON CONFLICT DO NOTHING",
        [row.event_id, targetId],
      );
    await tx.all("DELETE FROM document_event_people WHERE person_id=?", [
      sourceId,
    ]);
    await tx.all(
      "DELETE FROM relationships WHERE person_a=person_b AND family_id=?",
      [familyId],
    );
    for (const row of await tx.all(
      "SELECT event_id FROM event_people WHERE person_id=?",
      [sourceId],
    ))
      await tx.all(
        "INSERT INTO event_people(event_id,person_id) VALUES(?,?) ON CONFLICT DO NOTHING",
        [row.event_id, targetId],
      );
    await tx.all("DELETE FROM event_people WHERE person_id=?", [sourceId]);
    await tx.all("UPDATE people SET aliases=?,candidate_ids=? WHERE id=?", [
      json([
        ...new Set([
          ...parse(target.aliases),
          source.name,
          ...parse(source.aliases),
        ]),
      ]),
      json([]),
      targetId,
    ]);
    await tx.all("DELETE FROM people WHERE id=?", [sourceId]);
    for (const row of await tx.all("SELECT * FROM people WHERE family_id=?", [
      familyId,
    ]))
      await tx.all("UPDATE people SET candidate_ids=? WHERE id=?", [
        json(
          parse(row.candidate_ids).filter(
            (x: string) => x !== sourceId && x !== targetId,
          ),
        ),
        row.id,
      ]);
  });
}
