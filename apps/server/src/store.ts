import { saveAliasInfo } from "./alias-info.ts";
import {
  directionIssue,
  directKind,
  familyLinkError,
  nickname,
  normalizeName,
  relationshipIdentityKey,
  type Extraction,
  type Library,
  type Person,
  type Relationship,
  type Segment,
} from "@raices/shared";
import { randomUUID } from "node:crypto";
import { consolidateMergedAudioLinks, saveAudioLink } from "./audio-links.ts";
import type { Sql } from "./db.ts";
import { captureDetections } from "./detections.ts";
import { annotateEvidence } from "./evidence.ts";
import { compareTurns } from "./interview-originals.ts";
import { readLibraryRows } from "./library-query.ts";
import {
  buildLibrary,
  flagEvidenceConflicts,
  personFrom,
} from "./library-view.ts";
import {
  birthConflicts,
  corroboratedIdentity,
  matchPersonName,
} from "./person-identity.ts";
export { personFrom, resolveReferencePerson } from "./library-view.ts";

export const json = (value: unknown) => JSON.stringify(value);
const parse = (value: string) => JSON.parse(value);
export class FamilyConflict extends Error {}
export async function lockFamily(db: Sql, familyId: string) {
  if (process.env.DATABASE_URL)
    await db.all("SELECT pg_advisory_xact_lock(hashtext(?))", [
      `manual-family:${familyId}`,
    ]);
}
export async function recordedRelations(
  db: Sql,
  familyId: string,
  includePendingPeople = false,
): Promise<Relationship[]> {
  const peopleFilter = includePendingPeople
    ? ""
    : "AND person_a NOT IN (SELECT person_id FROM conversation_pending_people) AND person_b NOT IN (SELECT person_id FROM conversation_pending_people)";
  const rows = await db.all(
    `SELECT id,person_a,person_b,type,claim_id FROM audio_relationship_assertions WHERE family_id=? ${peopleFilter}
    UNION ALL SELECT id,person_a,person_b,type,'' AS claim_id FROM manual_relationships WHERE family_id=?
    UNION ALL SELECT r.id,r.person_a,r.person_b,r.type,r.claim_id FROM document_relationships r JOIN document_claims c ON c.id=r.claim_id WHERE r.family_id=? AND c.certainty='confirmed'`,
    [familyId, familyId, familyId],
  );
  return rows.map((r) => ({
    id: r.id,
    fromId: r.person_a,
    toId: r.person_b,
    type: r.type,
    claimId: r.claim_id,
  }));
}
export async function visibleTreePeople(
  db: Sql,
  family: string,
): Promise<Person[]> {
  const rows = await db.all(
    `SELECT p.* FROM people p WHERE p.family_id=?
    AND NOT EXISTS (SELECT 1 FROM conversation_pending_people q WHERE q.person_id=p.id)
    AND (NOT EXISTS (SELECT 1 FROM document_pending_people d WHERE d.person_id=p.id)
      OR EXISTS (SELECT 1 FROM document_claims c WHERE c.person_id=p.id AND c.certainty='confirmed')
      OR EXISTS (SELECT 1 FROM document_relationships r JOIN document_claims c ON c.id=r.claim_id WHERE c.certainty='confirmed' AND (r.person_a=p.id OR r.person_b=p.id))
      OR EXISTS (SELECT 1 FROM manual_relationships r WHERE r.person_a=p.id OR r.person_b=p.id)
      OR EXISTS (SELECT 1 FROM claims c WHERE c.person_id=p.id)
      OR EXISTS (SELECT 1 FROM event_people e WHERE e.person_id=p.id)
      OR EXISTS (SELECT 1 FROM audio_relationship_assertions r WHERE (r.person_a=p.id OR r.person_b=p.id)
        AND NOT EXISTS (SELECT 1 FROM conversation_pending_people q WHERE q.person_id IN (r.person_a,r.person_b))))`,
    [family],
  );
  return rows.map(personFrom);
}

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
export async function library(
  db: Sql,
  familyId: string,
  userId?: string,
): Promise<Library> {
  const result = buildLibrary(await readLibraryRows(db, familyId, userId));
  await annotateEvidence(db, familyId, result);
  return flagEvidenceConflicts(result);
}

// Enqueue in the same transaction as the terminal state. The file cleaner
// retries failed removals even after a restart.
export async function discardTemporaryAudio(tx: Sql, id: string) {
  const files = await tx.all(
    `SELECT audio_path FROM conversations WHERE id=? AND keep_audio=0
    UNION SELECT i.audio_path FROM interview_originals i JOIN conversations c ON c.id=i.conversation_id WHERE c.id=? AND c.keep_audio=0`,
    [id, id],
  );
  for (const { audio_path } of files)
    await tx.all(
      "INSERT INTO account_file_cleanup(kind,path,retry_at) VALUES('audio',?,?) ON CONFLICT DO NOTHING",
      [audio_path, new Date().toISOString()],
    );
  if (files.length)
    await tx.all("DELETE FROM interview_originals WHERE conversation_id=?", [
      id,
    ]);
}
// Caller holds the family lock. Every row in a generation shares a token.
// A new upload supersedes in-flight work without losing manual dismissals.
export async function scheduleTree(tx: Sql, family: string, manual = false) {
  const [previous] = await tx.all(
    "SELECT token FROM tree_rebuilds WHERE status IN ('queued','running') AND conversation_id IN (SELECT id FROM conversations WHERE family_id=?) LIMIT 1",
    [family],
  );
  const full = manual || previous?.token.startsWith("full:");
  const token = (full ? "full:" : "auto:") + randomUUID();
  await tx.all(
    `INSERT INTO tree_rebuilds(conversation_id,status,token)
    SELECT id,'queued',? FROM conversations c WHERE family_id=? AND status='ready' AND EXISTS (SELECT 1 FROM segments WHERE conversation_id=c.id)
    ON CONFLICT(conversation_id) DO UPDATE SET status='queued',token=excluded.token,lease_until=NULL`,
    [token, family],
  );
}
export async function saveExtraction(
  db: Sql,
  conversationId: string,
  segments: Segment[],
  extraction: Extraction & { title?: string },
  match?: { label: string; personId: string; user: string; version: string },
) {
  await db.transaction(async (tx) => {
    const [conversation] = await tx.all(
      "SELECT * FROM conversations WHERE id=?",
      [conversationId],
    );
    if (!conversation || conversation.status === "ready") return;
    await lockFamily(tx, conversation.family_id);
    if (
      (
        await tx.all("SELECT status FROM conversations WHERE id=?", [
          conversationId,
        ])
      )[0]?.status === "ready"
    )
      return;
    const people = await visibleTreePeople(tx, conversation.family_id);
    const known = await recordedRelations(tx, conversation.family_id);
    const personIds = new Map<string, string>();
    const conflictsByAge = await birthConflicts(
      tx,
      conversation.family_id,
      extraction,
    );
    const initial = new Map(
      extraction.people.map((item) => [
        item.key,
        matchPersonName(item, people).match,
      ]),
    );
    for (const [key, p] of initial)
      if (p && conflictsByAge.has(JSON.stringify([key, p.id])))
        initial.set(key, undefined);
    const duplicated = new Set<string>();
    const mentionedIds = new Set<string>();
    for (const matched of initial.values())
      if (matched) {
        if (mentionedIds.has(matched.id)) duplicated.add(matched.id);
        mentionedIds.add(matched.id);
      }
    const usedIds = new Set<string>();
    const knownParent = new Map<string, Set<string>>();
    for (const r of known) {
      const role = directKind(r.type);
      if (role !== "father" && role !== "mother") continue;
      const slot = r.toId + "|" + role;
      const parents = knownParent.get(slot) || new Set<string>();
      parents.add(r.fromId);
      knownParent.set(slot, parents);
    }
    const proposedIds = new Set<string>();
    const createdIds = new Set<string>();
    const mentions = [...extraction.people].sort(
      (a, b) =>
        b.name.trim().length - a.name.trim().length ||
        a.key.localeCompare(b.key),
    );
    for (const item of mentions) {
      const { short, candidates } = matchPersonName(item, people);
      // A person who already occupies the named parental role is also a review
      // candidate, even when the transcription spelled their name differently.
      const parents = new Set<string>();
      for (const r of extraction.relationships) {
        if (r.fromKey !== item.key) continue;
        const child = initial.get(r.toKey);
        const role = directKind(r.type);
        if (!child || (role !== "father" && role !== "mother")) continue;
        for (const id of knownParent.get(child.id + "|" + role) || [])
          parents.add(id);
      }
      const resolved =
        initial.get(item.key) ??
        corroboratedIdentity(item, candidates, extraction, initial, known);
      const established =
        resolved && !conflictsByAge.has(JSON.stringify([item.key, resolved.id]))
          ? resolved
          : undefined;
      const collapsesLink =
        established &&
        extraction.relationships.some(
          (r) =>
            (r.fromKey === item.key &&
              personIds.get(r.toKey) === established.id) ||
            (r.toKey === item.key &&
              personIds.get(r.fromKey) === established.id),
        );
      const match =
        established &&
        !collapsesLink &&
        !duplicated.has(established.id) &&
        !usedIds.has(established.id)
          ? established
          : undefined;
      const candidateIds = new Set(
        candidates.filter((p) => !proposedIds.has(p.id)).map((p) => p.id),
      );
      for (const parent of parents) candidateIds.add(parent);
      for (const p of people)
        if (!proposedIds.has(p.id) && nickname(item.name, p.name))
          candidateIds.add(p.id);
      const id = match?.id || randomUUID();
      personIds.set(item.key, id);
      usedIds.add(id);
      if (!match) {
        createdIds.add(id);
        await tx.all(
          "INSERT INTO people(id,family_id,name,aliases,candidate_ids) VALUES(?,?,?,?,?)",
          [
            id,
            conversation.family_id,
            item.name,
            json(item.aliases),
            json([...candidateIds]),
          ],
        );
        await saveAliasInfo(
          tx,
          id,
          item.aliases,
          "audio",
          [],
          undefined,
          conversationId,
        );
        if (candidateIds.size || short || candidates.length) {
          proposedIds.add(id);
          await tx.all(
            "INSERT INTO conversation_pending_people(person_id,conversation_id) VALUES(?,?)",
            [id, conversationId],
          );
        }
        people.push({
          id,
          name: item.name,
          aliases: item.aliases,
          candidateIds: [...candidateIds],
        });
      }
    }
    for (const s of segments)
      await tx.all(
        "INSERT INTO segments(id,conversation_id,start_time,end_time,text,speaker) VALUES(?,?,?,?,?,?)",
        [s.id, conversationId, s.start, s.end, s.text, s.speaker],
      );
    if (
      match &&
      people.some((p) => p.id === match.personId) &&
      segments.some((s) => s.speaker === match.label)
    ) {
      // Recheck consent and ownership after extraction. Never replace a manual assignment.
      await tx.all(
        `INSERT INTO conversation_speakers(conversation_id,speaker,person_id,revision,changed_by)
        SELECT m.conversation_id,?,v.person_id,1,m.manager FROM voice_profiles v
        JOIN media_permissions m ON m.manager=CAST(v.user_id AS TEXT)
        WHERE m.conversation_id=? AND v.family_id=? AND v.user_id=? AND v.person_id=?
        AND v.version=? AND v.role='owner' ON CONFLICT DO NOTHING`,
        [
          match.label,
          conversationId,
          conversation.family_id,
          match.user,
          match.personId,
          match.version,
        ],
      );
    }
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
    const byKey = new Map(known.map((r) => [relationshipIdentityKey(r), r]));
    const conflictedClaims = new Set<string>();
    const proposals = extraction.relationships.map((r) => ({
      fromId: personIds.get(r.fromKey)!,
      toId: personIds.get(r.toKey)!,
      type: r.type,
      claimKey: r.claimKey,
    }));
    const blocked = new Map<string, string>();
    for (const [i, link] of proposals.entries()) {
      const raw = extraction.relationships[i];
      const claim = extraction.claims.find((c) => c.key === link.claimKey);
      const source = segments.find((s) => s.id === claim?.segmentId);
      const name = (key: string) =>
        extraction.people.find((p) => p.key === key)?.name ?? "";
      const reason =
        !claim?.quote.trim() || !source?.text.includes(claim.quote)
          ? "Falta una cita localizable en el audio."
          : (directionIssue(
              claim.quote,
              name(raw.fromKey),
              name(raw.toKey),
              link.type,
            ) ?? familyLinkError(known, link));
      if (reason) blocked.set(link.claimKey, reason);
    }
    const candidates = proposals.filter((link) => !blocked.has(link.claimKey));
    for (const link of candidates) {
      const reason = familyLinkError(
        [...known, ...candidates.filter((other) => other !== link)],
        link,
      );
      if (reason) blocked.set(link.claimKey, reason);
    }
    const eligible = proposals.filter((link) => !blocked.has(link.claimKey));
    for (const [key, reason] of blocked) {
      conflictedClaims.add(key);
      const claimId = claimIds.get(key);
      if (claimId)
        await tx.all(
          "INSERT INTO audio_link_blocks(claim_id,reason) VALUES(?,?)",
          [claimId, reason],
        );
    }
    const linked = new Set<string>();
    for (const link of eligible) {
      linked.add(link.fromId);
      linked.add(link.toId);
      await saveAudioLink(
        tx,
        conversation.family_id,
        { ...link, id: randomUUID(), claimId: claimIds.get(link.claimKey)! },
        byKey,
      );
    }
    for (const link of proposals.filter((r) =>
      conflictedClaims.has(r.claimKey),
    )) {
      for (const id of [link.fromId, link.toId]) {
        if (createdIds.has(id) && !linked.has(id) && !proposedIds.has(id)) {
          await tx.all(
            "INSERT INTO conversation_pending_people(person_id,conversation_id) VALUES(?,?) ON CONFLICT DO NOTHING",
            [id, conversationId],
          );
          proposedIds.add(id);
        }
      }
    }
    for (const key of conflictedClaims)
      await tx.all("UPDATE claims SET certainty='contradictory' WHERE id=?", [
        claimIds.get(key),
      ]);
    for (const e of extraction.events) {
      const id = randomUUID();
      let certainty = e.certainty;
      const uniqueEvent = [
        "nacimiento",
        "fallecimiento",
        "muerte",
        "defuncion",
        "birth",
        "death",
        "nacio",
        "murio",
        "fallecio",
      ].includes(normalizeName(e.type));
      if (
        e.year !== null &&
        (!uniqueEvent || e.personKeys.length === 1) &&
        !["approximate", "inferred"].includes(e.certainty)
      ) {
        const prior = await tx.all(
          "SELECT DISTINCT ev.*, ep.person_id FROM events ev JOIN event_people ep ON ep.event_id=ev.id JOIN conversations c ON c.id=ev.conversation_id WHERE c.family_id=? AND ev.year IS NOT NULL AND ev.year<>? AND ev.certainty NOT IN ('approximate','inferred') AND (?=0 OR (SELECT COUNT(*) FROM event_people WHERE event_id=ev.id)=1)",
          [conversation.family_id, e.year, uniqueEvent ? 1 : 0],
        );
        const involved = new Set(e.personKeys.map((key) => personIds.get(key)));
        const conflicts = prior.filter(
          (old) =>
            involved.has(old.person_id) &&
            normalizeName(old.type) === normalizeName(e.type) &&
            (uniqueEvent ||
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
      for (const personId of new Set(
        e.personKeys.map((key) => personIds.get(key)),
      ))
        await tx.all(
          "INSERT INTO event_people(event_id,person_id) VALUES(?,?)",
          [id, personId],
        );
      for (const key of new Set(e.claimKeys))
        await tx.all(
          "INSERT INTO event_claims(event_id,claim_id) VALUES(?,?)",
          [id, claimIds.get(key)],
        );
    }
    await tx.all(
      "UPDATE conversations SET status='ready', summary=?, error=NULL, extraction=?, title=CASE WHEN title='Una conversación familiar' AND ?<>'' THEN ? ELSE title END WHERE id=?",
      [
        extraction.summary +
          (conflictedClaims.size
            ? "\n\nAlgunos parentescos no se añadieron al árbol porque son incompatibles con los vínculos registrados. Revisa los datos marcados como versiones diferentes."
            : ""),
        json(extraction),
        extraction.title?.trim().slice(0, 180) || "",
        extraction.title?.trim().slice(0, 180) || "",
        conversationId,
      ],
    );
    const originals = await tx.all(
      "SELECT transcript FROM interview_originals WHERE conversation_id=? ORDER BY position",
      [conversationId],
    );
    if (originals.length) {
      const report = compareTurns(
        originals.map((t) => (t.transcript ? parse(t.transcript) : null)),
        segments,
      );
      await tx.all(
        "INSERT INTO interview_comparisons(conversation_id,report) VALUES(?,?)",
        [conversationId, json(report)],
      );
      await tx.all(
        "UPDATE interview_originals SET transcript=NULL WHERE conversation_id=?",
        [conversationId],
      );
    }
    if (segments.length) await scheduleTree(tx, conversation.family_id);
    await discardTemporaryAudio(tx, conversationId);
    await tx.all("DELETE FROM audio_progress WHERE conversation_id=?", [
      conversationId,
    ]);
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
    await lockFamily(tx, familyId);
    const rows = await tx.all(
      "SELECT * FROM people WHERE family_id=? AND id IN (?,?)",
      [familyId, sourceId, targetId],
    );
    const source = rows.find((x) => x.id === sourceId),
      target = rows.find((x) => x.id === targetId);
    if (!source || !target) throw new Error("Persona inexistente");
    // A pending document can also establish that these are distinct people.
    // Reject the merge before updating any reference, even for an unconfirmed citation.
    if (
      (
        await tx.all(
          "SELECT id FROM document_relationships WHERE family_id=? AND ((person_a=? AND person_b=?) OR (person_a=? AND person_b=?))",
          [familyId, sourceId, targetId, targetId, sourceId],
        )
      ).length
    )
      throw new FamilyConflict(
        "Un documento relaciona estas dos personas. Revisa sus citas antes de unirlas.",
      );
    const records = await recordedRelations(tx, familyId, true);
    const remaining = records.filter(
      (r) => r.fromId !== sourceId && r.toId !== sourceId,
    );
    for (const row of records.filter(
      (r) => r.fromId === sourceId || r.toId === sourceId,
    )) {
      if (row.fromId === targetId || row.toId === targetId)
        throw new FamilyConflict(
          "No se pueden unir personas vinculadas entre sí. Revisa el parentesco.",
        );
      const link = {
        ...row,
        fromId: row.fromId === sourceId ? targetId : row.fromId,
        toId: row.toId === sourceId ? targetId : row.toId,
      };
      const reason = familyLinkError(remaining, link);
      if (reason) throw new FamilyConflict(reason);
      remaining.push(link);
    }
    const overrides = await tx.all(
      "SELECT person_id,gender FROM person_genders WHERE person_id IN (?,?)",
      [sourceId, targetId],
    );
    if (overrides.length === 2 && overrides[0].gender !== overrides[1].gender)
      throw new FamilyConflict(
        "Las fichas tienen géneros distintos. Revísalos antes de unirlas.",
      );
    if (overrides.length === 1 && overrides[0].person_id === sourceId)
      await tx.all("UPDATE person_genders SET person_id=? WHERE person_id=?", [
        targetId,
        sourceId,
      ]);
    const birthdays = await tx.all(
      "SELECT person_id, CAST(birth_date AS TEXT) AS date FROM person_birthdays WHERE person_id IN (?,?)",
      [sourceId, targetId],
    );
    if (birthdays.length === 2 && birthdays[0].date !== birthdays[1].date)
      throw new FamilyConflict(
        "Las fichas tienen fechas de nacimiento distintas. Revísalas antes de unirlas.",
      );
    if (birthdays.length === 1 && birthdays[0].person_id === sourceId)
      await tx.all(
        "UPDATE person_birthdays SET person_id=? WHERE person_id=?",
        [targetId, sourceId],
      );
    await tx.all(
      "UPDATE document_context SET perspective_id=? WHERE perspective_id=?",
      [targetId, sourceId],
    );
    await tx.all(
      "UPDATE segment_speakers SET person_id=?, revision=revision+1 WHERE person_id=?",
      [targetId, sourceId],
    );
    await tx.all(
      "INSERT INTO conversation_participants(conversation_id,person_id) SELECT conversation_id,? FROM conversation_participants WHERE person_id=? ON CONFLICT DO NOTHING",
      [targetId, sourceId],
    );
    await tx.all(
      "UPDATE conversation_speakers SET person_id=?, revision=revision+1 WHERE person_id=? AND conversation_id IN (SELECT id FROM conversations WHERE family_id=?)",
      [targetId, sourceId, familyId],
    );
    await tx.all(
      "UPDATE family_reference_people SET person_id=? WHERE person_id=? AND family_id=?",
      [targetId, sourceId, familyId],
    );
    await tx.all(
      "UPDATE manual_relationships SET person_a=? WHERE person_a=? AND family_id=?",
      [targetId, sourceId, familyId],
    );
    await tx.all(
      "UPDATE manual_relationships SET person_b=? WHERE person_b=? AND family_id=?",
      [targetId, sourceId, familyId],
    );
    await tx.all(
      "UPDATE person_source_searches SET person_id=? WHERE person_id=? AND family_id=?",
      [targetId, sourceId, familyId],
    );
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
    for (const row of await tx.all(
      "SELECT document_id FROM document_people WHERE person_id=?",
      [sourceId],
    )) {
      await captureDetections(tx, row.document_id);
      await tx.all(
        "UPDATE document_detections SET target_id=?,decision='merged' WHERE document_id=? AND target_id=?",
        [targetId, row.document_id, sourceId],
      );
      await tx.all(
        "INSERT INTO document_people(document_id,person_id) VALUES(?,?) ON CONFLICT DO NOTHING",
        [row.document_id, targetId],
      );
    }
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
    for (const row of await tx.all(
      "SELECT event_id FROM event_people WHERE person_id=?",
      [sourceId],
    ))
      await tx.all(
        "INSERT INTO event_people(event_id,person_id) VALUES(?,?) ON CONFLICT DO NOTHING",
        [row.event_id, targetId],
      );
    await tx.all("DELETE FROM event_people WHERE person_id=?", [sourceId]);
    const previousAliases = parse(target.aliases) as string[];
    const mergedAliases = [
      ...new Set([
        ...previousAliases,
        source.name,
        ...(parse(source.aliases) as string[]),
      ]),
    ];
    await tx.all("UPDATE people SET aliases=?,candidate_ids=? WHERE id=?", [
      json(mergedAliases),
      json([]),
      targetId,
    ]);
    await saveAliasInfo(tx, targetId, mergedAliases, "merge", previousAliases);
    await tx.all("DELETE FROM people WHERE id=?", [sourceId]);
    await consolidateMergedAudioLinks(
      tx,
      familyId,
      targetId,
      await recordedRelations(tx, familyId, true),
    );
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
