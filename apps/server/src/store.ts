import {selectHighlights} from "./highlights.ts";
import {readMarks} from "@raices/shared";
import {compareTurns} from "./interview-originals.ts";
import {captureDetections} from "./detections.ts";
import { annotateEvidence } from "./evidence.ts";
import { proposeSummary } from "./branch-evidence.ts";
import { documentCandidates, documentClaimError } from "./document-review.ts";
import { randomUUID } from "node:crypto";
import {
  nickname,directionIssue,citationIssue,identityIndex,normalizeName,
  directKind,
  familyLinkError,
  type Relationship,
  relationshipIdentityKey,
  uniqueFamilyLinks,
  type Library,
  type Person,
  type Segment,
  type Extraction,
} from "@raices/shared";
import { saveAudioLink, consolidateMergedAudioLinks } from "./audio-links.ts";
import { matchPersonName,corroboratedIdentity,birthConflicts } from "./person-identity.ts";
import type { Sql, Row } from "./db.ts";
export const json = (value: unknown) => JSON.stringify(value);
const parse = (value: string) => JSON.parse(value);
export const personFrom = (p: Row): Person => ({
  id: p.id,
  name: p.name,
  aliases: parse(p.aliases),
  candidateIds: parse(p.candidate_ids),
});
export class FamilyConflict extends Error {}
export async function lockFamily(db: Sql, familyId: string) {
  if (process.env.DATABASE_URL) await db.all("SELECT pg_advisory_xact_lock(hashtext(?))", [`manual-family:${familyId}`]);
}
export async function recordedRelations(db: Sql, familyId: string, includePendingPeople = false): Promise<Relationship[]> {
  const peopleFilter = includePendingPeople ? "" : "AND person_a NOT IN (SELECT person_id FROM conversation_pending_people) AND person_b NOT IN (SELECT person_id FROM conversation_pending_people)";
  const rows = await db.all(`SELECT id,person_a,person_b,type,claim_id FROM audio_relationship_assertions WHERE family_id=? ${peopleFilter}
    UNION ALL SELECT id,person_a,person_b,type,'' AS claim_id FROM manual_relationships WHERE family_id=?
    UNION ALL SELECT r.id,r.person_a,r.person_b,r.type,r.claim_id FROM document_relationships r JOIN document_claims c ON c.id=r.claim_id WHERE r.family_id=? AND c.certainty='confirmed'`, [familyId, familyId, familyId]);
  return rows.map((r) => ({ id: r.id, fromId: r.person_a, toId: r.person_b, type: r.type, claimId: r.claim_id }));
}
export async function visibleTreePeople(db: Sql, family: string): Promise<Person[]> {
  const rows = await db.all(`SELECT p.* FROM people p WHERE p.family_id=?
    AND NOT EXISTS (SELECT 1 FROM conversation_pending_people q WHERE q.person_id=p.id)
    AND (NOT EXISTS (SELECT 1 FROM document_pending_people d WHERE d.person_id=p.id)
      OR EXISTS (SELECT 1 FROM document_claims c WHERE c.person_id=p.id AND c.certainty='confirmed')
      OR EXISTS (SELECT 1 FROM document_relationships r JOIN document_claims c ON c.id=r.claim_id WHERE c.certainty='confirmed' AND (r.person_a=p.id OR r.person_b=p.id))
      OR EXISTS (SELECT 1 FROM manual_relationships r WHERE r.person_a=p.id OR r.person_b=p.id)
      OR EXISTS (SELECT 1 FROM claims c WHERE c.person_id=p.id)
      OR EXISTS (SELECT 1 FROM event_people e WHERE e.person_id=p.id)
      OR EXISTS (SELECT 1 FROM audio_relationship_assertions r WHERE (r.person_a=p.id OR r.person_b=p.id)
        AND NOT EXISTS (SELECT 1 FROM conversation_pending_people q WHERE q.person_id IN (r.person_a,r.person_b))))`, [family]);
  return rows.map(personFrom);
}

export function resolveReferencePerson(people: Person[], profileName: string | null, username: string | null): string | null {
  if (profileName) {
    const matches = people.filter((person) => normalizeName(person.name) === normalizeName(profileName));
    if (matches.length === 1) return matches[0].id;
    return null;
  }
  const usernameKey = normalizeName(username || "").replace(/[^\p{L}\p{N}]/gu, "");
  if (usernameKey.length < 5) return null;
  const matches = people.filter((person) => {
    const parts = normalizeName(person.name).split(" ").filter(Boolean);
    if (parts.length < 2) return false;
    const compact = (value: string) => value.replace(/[^\p{L}\p{N}]/gu, "");
    return compact(parts.join("")) === usernameKey || compact(parts.slice(0, 2).join("")) === usernameKey;
  });
  return matches.length === 1 ? matches[0].id : null;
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
export async function library(db: Sql, familyId: string, userId?: string): Promise<Library> {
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
      await captureDetections(tx,archive.document_id);
      await tx.all("DELETE FROM document_review_archives WHERE document_id=?", [archive.document_id]);
    }
  });
  const conversations = await db.all(
    "SELECT c.*,EXISTS(SELECT 1 FROM audio_progress ap WHERE ap.conversation_id=c.id) AS has_progress,(SELECT COUNT(*) FROM interview_originals i WHERE i.conversation_id=c.id) AS original_count,(SELECT report FROM interview_comparisons r WHERE r.conversation_id=c.id) AS comparison FROM conversations c WHERE c.family_id=? ORDER BY created_at DESC",
    [familyId],
  );
  const personRows = await db.all(
    "SELECT p.*, g.gender AS gender_override, CAST(b.birth_date AS TEXT) AS birth_date FROM people p LEFT JOIN person_genders g ON g.person_id=p.id LEFT JOIN person_birthdays b ON b.person_id=p.id WHERE p.family_id=? ORDER BY p.name",
    [familyId],
  );
  const people = personRows.map(personFrom);
  const pendingRows = await db.all("SELECT cpp.person_id,cpp.conversation_id FROM conversation_pending_people cpp JOIN people p ON p.id=cpp.person_id WHERE p.family_id=?", [familyId]);
  const pendingIds = new Set(pendingRows.map((row) => row.person_id));
  const audioRows = await db.all("SELECT * FROM audio_relationship_assertions WHERE family_id=?", [familyId]);
  const citationIds = new Set(audioRows.filter((r) => r.id !== r.anchor_id).map((r) => r.id));
  const audioLinks = audioRows.map((r) => ({
    id: r.id,
    fromId: r.person_a,
    toId: r.person_b,
    type: r.type,
    claimId: r.claim_id,
  }));
  const relationships = audioLinks.filter((r) => !pendingIds.has(r.fromId) && !pendingIds.has(r.toId));
  const manualRelationships = (await db.all("SELECT * FROM manual_relationships WHERE family_id=?", [familyId])).map((r) => ({ id: r.id, fromId: r.person_a, toId: r.person_b, type: r.type, claimId: "" }));
  relationships.push(...manualRelationships);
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
  const explicitReference = userId ? (await db.all("SELECT person_id FROM family_reference_people WHERE family_id=? AND user_id=?", [familyId, userId]))[0]?.person_id : null;
  result.documents = [];
  for (const d of await db.all(
    "SELECT d.*, ctx.author,ctx.perspective_id,o.extracted_text AS original, o.origin FROM documents d LEFT JOIN document_context ctx ON ctx.document_id=d.id LEFT JOIN source_documents o ON o.id=d.id WHERE d.family_id=? ORDER BY d.created_at DESC",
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
      if (!confirmedClaims.has(relation.claimId) || pendingIds.has(relation.fromId) || pendingIds.has(relation.toId)) continue;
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
    const detections=await db.all("SELECT detection_id,original_name,target_id,decision FROM document_detections WHERE document_id=? ORDER BY detection_id",[d.id]);
    result.documents.push({
      author:d.author??undefined,perspectiveId:d.perspective_id??undefined,
      approvedIds:(await db.all("SELECT c.id FROM document_claims c JOIN document_approvals a ON c.id=a.claim_id WHERE c.document_id=? AND c.certainty='confirmed'",[d.id])).map(r=>r.id),
      exclusions:(await db.all("SELECT kind,ordinal,label,reason FROM document_exclusions WHERE document_id=? ORDER BY kind,ordinal",[d.id])).map(x=>({kind:x.kind,ordinal:x.ordinal,label:x.label,reason:x.reason})),
      detections:detections.map(x=>({id:x.detection_id,name:x.original_name,targetId:x.target_id,decision:x.decision})),
      id: d.id,
      title: d.title,
      kind: d.kind,
      fileName: d.file_name,
      mimeType: d.mime_type,
      createdAt: d.created_at,
      status: d.status,
      summary: d.summary,
      text: d.extracted_text,
      originalText: d.original !== d.extracted_text ? d.original : undefined,
      origin: d.origin ?? undefined,
      error: d.error,
      personIds: (
        await db.all(
          "SELECT person_id FROM document_people WHERE document_id=?",
          [d.id],
        )
      ).map((p) => p.person_id),
      people: (await db.all("SELECT p.* FROM people p JOIN document_people dp ON dp.person_id=p.id WHERE dp.document_id=? ORDER BY p.name", [d.id])).map(personFrom),
      claims: (
        await db.all("SELECT c.*, (SELECT o.quote FROM source_document_claims o WHERE o.id=c.id) AS original_quote, (SELECT o.statement FROM source_document_claims o WHERE o.id=c.id) AS original_statement FROM document_claims c WHERE c.document_id=?", [
          d.id,
        ])
      ).map((c) => ({
        id: c.id,
        personId: c.person_id,
        quote: c.quote,
        originalQuote: c.original_quote !== c.quote ? c.original_quote : undefined,
        originalStatement: c.original_statement !== c.statement ? c.original_statement : undefined,
        statement: c.statement,
        certainty: c.certainty,
      })),
      relationships: documentRelationships,
      events: documentEvents,
    });
  }
  result.relationships = uniqueFamilyLinks(result.relationships!.sort((a, b) => Number(citationIds.has(a.id)) - Number(citationIds.has(b.id))));
  result.people = people.filter((person) => visibleIds.has(person.id) && !pendingIds.has(person.id));
  const visible = new Set(result.people.map((p) => p.id));
  const overrides = personRows.filter(row => row.gender_override && visible.has(row.id));
  if (overrides.length) result.genderOverrides = Object.fromEntries(overrides.map(row => [row.id, row.gender_override]));
  const dated = personRows.filter(row => row.birth_date && visible.has(row.id));
  if (dated.length) result.birthdays = Object.fromEntries(dated.map(row => [row.id, row.birth_date]));
  for (const doc of result.documents) {
    for (const person of doc.people || []) {
      if (visible.has(person.id)) continue;
      person.matches = documentCandidates(person, doc.relationships, result.people, result.relationships);
      person.candidateIds = person.matches.map((m) => m.id);
    }
    for (const claim of doc.claims) {
      if (claim.certainty === "confirmed") continue;
      const links = doc.relationships.filter((r) => r.claimId === claim.id);
      const involved=links.flatMap(r=>[r.fromId,r.toId]);
      if(claim.personId)involved.push(claim.personId);
      const issue=doc.detections?.length?citationIssue(doc.originalText??doc.text,claim.originalQuote??claim.quote,involved,doc.detections):undefined;
      claim.reviewReason = issue??documentClaimError(claim.personId, links, result.people, result.relationships, claim.certainty);
    }
  }
  if (userId) {
    const [account] = await db.all("SELECT u.username,p.first_name,p.surname1,p.surname2 FROM app_users u LEFT JOIN account_profiles p ON p.user_id=u.id WHERE u.id=?", [userId]);
    const profileName = account?.first_name && account?.surname1 ? [account.first_name, account.surname1, account.surname2].filter(Boolean).join(" ") : null;
    result.referencePersonId = result.people.some((person) => person.id === explicitReference) ? explicitReference : resolveReferencePerson(result.people, profileName, account?.username || null);
  }
  const participantRows = await db.all(
    "SELECT p.* FROM conversation_participants p JOIN conversations c ON c.id=p.conversation_id WHERE c.family_id=?", [familyId],
  );
  const summaryRows = await db.all(
    "SELECT r.* FROM summary_revisions r JOIN conversations c ON c.id=r.conversation_id WHERE c.family_id=? ORDER BY r.revision DESC", [familyId],
  );
  for (const c of conversations) {
    const segments = (
      await db.all(
        "SELECT s.*, o.text AS original, o.origin, v.person_id AS override_id, v.inherit, v.revision FROM segments s LEFT JOIN source_segments o ON o.id=s.id LEFT JOIN segment_speakers v ON v.segment_id=s.id WHERE s.conversation_id=? ORDER BY s.start_time",
        [c.id],
      )
    ).map((s) => ({
      id: s.id,
      start: s.start_time,
      end: s.end_time,
      text: s.text,
      originalText: s.original !== s.text ? s.original : undefined,
      origin: s.origin ?? undefined,
      speaker: s.speaker,
      voiceOverride: s.revision ? {personId: visible.has(s.override_id)?s.override_id:null, inherit:!!s.inherit, revision:s.revision} : undefined,
    }));
    const claims = (
      await db.all("SELECT c.*, (SELECT reason FROM audio_link_blocks b WHERE b.claim_id=c.id) AS block_reason, (SELECT o.quote FROM source_claims o WHERE o.id=c.id) AS original_quote, (SELECT o.statement FROM source_claims o WHERE o.id=c.id) AS original_statement FROM claims c WHERE c.conversation_id=?", [c.id])
    ).map((x) => ({
      id: x.id,
      conversationId: c.id,
      personId: x.person_id,
      segmentId: x.segment_id,
      ...(x.block_reason&&{blockReason:x.block_reason}),
      quote: x.quote,
      originalQuote: x.original_quote !== x.quote ? x.original_quote : undefined,
      originalStatement: x.original_statement !== x.statement ? x.original_statement : undefined,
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
    const claimIds = new Set(claims.map(claim => claim.id));
    const speakers = await db.all("SELECT speaker, person_id, revision FROM conversation_speakers WHERE conversation_id=?", [c.id]);
    const participants = participantRows.filter(row => row.conversation_id === c.id);
    const history = summaryRows.filter(row => row.conversation_id === c.id);
    const marks = readMarks(c.bookmarks);
    result.conversations.push({
      ...(c.comparison && {interviewComparison:parse(c.comparison)}),
      ...(!c.keep_audio && {audioAvailable:false}),
      ...(c.keep_audio && Number(c.original_count)>0 && {originalCount:Number(c.original_count)}),
      participantIds:participants.map(r=>r.person_id).filter(id=>visible.has(id)),
      summaryProposal:proposeSummary(c.summary,segments),
      summaryHistory:history.map(r=>({revision:r.revision,previous:r.previous_summary,accepted:r.accepted_summary,createdAt:r.created_at})),
      speakers: speakers.map(row => ({ label: row.speaker, personId: visible.has(row.person_id) ? row.person_id : null, revision: row.revision })),
      pendingLinks:audioLinks.filter(r=>claimIds.has(r.claimId)&&(pendingIds.has(r.fromId)||pendingIds.has(r.toId))),
      evidenceLinks: relationships.filter(link => claimIds.has(link.claimId)),
      id: c.id,
      title: c.title,
      createdAt: c.created_at,
      duration: c.duration,
      status: c.status,
      summary: c.summary,
      error: c.error,
      ...(!c.keep_audio && c.status==="failed" && !c.has_progress && {
        canRetry:false,
        error:"No se pudo guardar la transcripción. Se ha solicitado el borrado del audio temporal. Si conservas el original, vuelve a importarlo.",
      }),
      mimeType: c.mime_type,
      ...marks,
      ...(c.status==="ready" && c.extraction && {highlights:selectHighlights(segments,marks.bookmarks,parse(c.extraction)?.highlights)}),
      segments,
      claims,
      events,
      pendingPeople: people.filter((person) => pendingRows.some((row) => row.person_id === person.id && row.conversation_id === c.id)),
    });
  }
  const rank=identityIndex(result);
  for(const c of result.conversations)for(const p of c.pendingPeople??[]){
    p.matches=rank(p,c.pendingLinks??[]);
  }
  for(const d of result.documents??[])for(const p of d.people??[]){
    if(!visible.has(p.id))p.matches=rank(p,d.relationships);
  }
  for(const p of result.people){
    const choices=result.people.filter(other=>p.candidateIds.includes(other.id)||nickname(p.name,other.name));
    if(choices.length)p.matches=rank(p,result.relationships??[],choices);
  }
  const locations=new Map((await db.all(`SELECT p.* FROM document_passages p
    JOIN document_claims c ON p.claim_id=c.id JOIN documents d ON c.document_id=d.id WHERE d.family_id=?`,[familyId])).map(row=>[row.claim_id,row]));
  const files=await db.all("SELECT f.* FROM document_fingerprints f JOIN documents d ON f.document_id=d.id WHERE d.family_id=?",[familyId]);
  for(const doc of result.documents??[]){
    const digest=files.find(f=>f.document_id===doc.id)?.digest;
    if(digest)doc.identicalFiles=files.filter(f=>f.digest===digest&&f.document_id!==doc.id).map(f=>f.document_id);
    for(const c of doc.claims){
      const row=locations.get(c.id);
      if(row){c.passages=JSON.parse(row.passages);c.passageRevision=row.revision;}
    }
  }
  if(userId){
    const permissions=await db.all(`SELECT m.* FROM media_permissions m
      LEFT JOIN documents d ON d.id=m.document_id LEFT JOIN conversations c ON c.id=m.conversation_id
      WHERE d.family_id=? OR c.family_id=?`,[familyId,familyId]);
    const byId=new Map(permissions.map(r=>[r.id,r]));
    for(const item of [...result.conversations,...(result.documents??[])]){
      const row=byId.get(("segments" in item?"audio:":"document:")+item.id);
      if(row)item.media={revision:row.revision,policy:row.policy,canEdit:row.manager===userId,
        tags:JSON.parse(row.tags),subjects:JSON.parse(row.subjects).filter((id:string)=>visible.has(id))};
    }
  }
  await annotateEvidence(db,familyId,result);
  for (const doc of result.documents ?? []) {
    for (const claim of doc.claims) {
      if (claim.evidence?.annotated && (claim.evidence.review === "contradictory" || claim.evidence.reasoning === "hypothesis" || claim.evidence.stale))
        claim.reviewReason = "Revisa la evidencia antes de confirmar.";
    }
  }
  return result;
}
// Enqueue in the same transaction as the terminal state. The file cleaner
// retries failed removals even after a restart.
export async function discardTemporaryAudio(tx: Sql, id: string) {
  const files = await tx.all(`SELECT audio_path FROM conversations WHERE id=? AND keep_audio=0
    UNION SELECT i.audio_path FROM interview_originals i JOIN conversations c ON c.id=i.conversation_id WHERE c.id=? AND c.keep_audio=0`, [id,id]);
  for (const {audio_path} of files)
    await tx.all("INSERT INTO account_file_cleanup(kind,path,retry_at) VALUES('audio',?,?) ON CONFLICT DO NOTHING",[audio_path,new Date().toISOString()]);
  if(files.length) await tx.all("DELETE FROM interview_originals WHERE conversation_id=?",[id]);
}
// Caller holds the family lock. Every row in a generation shares a token.
// A new upload supersedes in-flight work without losing manual dismissals.
export async function scheduleTree(tx: Sql,family:string,manual=false){
  const [previous]=await tx.all("SELECT token FROM tree_rebuilds WHERE status IN ('queued','running') AND conversation_id IN (SELECT id FROM conversations WHERE family_id=?) LIMIT 1",[family]);
  const full=manual||previous?.token.startsWith("full:");
  const token=(full?"full:":"auto:")+randomUUID();
  await tx.all(`INSERT INTO tree_rebuilds(conversation_id,status,token)
    SELECT id,'queued',? FROM conversations c WHERE family_id=? AND status='ready' AND EXISTS (SELECT 1 FROM segments WHERE conversation_id=c.id)
    ON CONFLICT(conversation_id) DO UPDATE SET status='queued',token=excluded.token,lease_until=NULL`,[token,family]);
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
    if ((await tx.all("SELECT status FROM conversations WHERE id=?", [conversationId]))[0]?.status === "ready") return;
    const people = await visibleTreePeople(tx, conversation.family_id);
    const known = await recordedRelations(tx, conversation.family_id);
    const personIds = new Map<string, string>();
    const conflictsByAge=await birthConflicts(tx,conversation.family_id,extraction);
    const initial = new Map(extraction.people.map((item) => [item.key, matchPersonName(item, people).match]));
    for(const [key,p] of initial)if(p&&conflictsByAge.has(JSON.stringify([key,p.id])))initial.set(key,undefined);
    const duplicated=new Set<string>();
    const mentionedIds=new Set<string>();
    for(const matched of initial.values())if(matched){
      if(mentionedIds.has(matched.id))duplicated.add(matched.id);
      mentionedIds.add(matched.id);
    }
    const usedIds=new Set<string>();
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
    const mentions = [...extraction.people].sort((a, b) => b.name.trim().length - a.name.trim().length || a.key.localeCompare(b.key));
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
        for (const id of knownParent.get(child.id + "|" + role) || []) parents.add(id);
      }
      const resolved = initial.get(item.key)??corroboratedIdentity(item,candidates,extraction,initial,known);
      const established=resolved&&!conflictsByAge.has(JSON.stringify([item.key,resolved.id]))?resolved:undefined;
      const collapsesLink = established && extraction.relationships.some((r) =>
        (r.fromKey === item.key && personIds.get(r.toKey) === established.id) ||
        (r.toKey === item.key && personIds.get(r.fromKey) === established.id));
      const match = established && !collapsesLink && !duplicated.has(established.id) && !usedIds.has(established.id) ? established : undefined;
      const candidateIds = new Set(candidates.filter((p) => !proposedIds.has(p.id)).map((p) => p.id));
      for (const parent of parents) candidateIds.add(parent);
      for(const p of people)if(!proposedIds.has(p.id)&&nickname(item.name,p.name))candidateIds.add(p.id);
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
    if (match && people.some(p => p.id === match.personId) && segments.some(s => s.speaker === match.label)) {
      // Recheck consent and ownership after extraction. Never replace a manual assignment.
      await tx.all(`INSERT INTO conversation_speakers(conversation_id,speaker,person_id,revision,changed_by)
        SELECT m.conversation_id,?,v.person_id,1,m.manager FROM voice_profiles v
        JOIN media_permissions m ON m.manager=CAST(v.user_id AS TEXT)
        WHERE m.conversation_id=? AND v.family_id=? AND v.user_id=? AND v.person_id=?
        AND v.version=? AND v.role='owner' ON CONFLICT DO NOTHING`,
        [match.label, conversationId, conversation.family_id, match.user, match.personId, match.version]);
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
      fromId: personIds.get(r.fromKey)!, toId: personIds.get(r.toKey)!, type: r.type, claimKey: r.claimKey,
    }));
    const blocked=new Map<string,string>();
    for(const [i,link] of proposals.entries()){
      const raw=extraction.relationships[i];
      const claim=extraction.claims.find(c=>c.key===link.claimKey);
      const source=segments.find(s=>s.id===claim?.segmentId);
      const name=(key:string)=>extraction.people.find(p=>p.key===key)?.name??"";
      const reason=!claim?.quote.trim()||!source?.text.includes(claim.quote)
        ?"Falta una cita localizable en el audio."
        :directionIssue(claim.quote,name(raw.fromKey),name(raw.toKey),link.type)??familyLinkError(known,link);
      if(reason)blocked.set(link.claimKey,reason);
    }
    const candidates=proposals.filter(link=>!blocked.has(link.claimKey));
    for(const link of candidates){
      const reason=familyLinkError([...known,...candidates.filter(other=>other!==link)],link);
      if(reason)blocked.set(link.claimKey,reason);
    }
    const eligible=proposals.filter(link=>!blocked.has(link.claimKey));
    for(const [key,reason] of blocked){
      conflictedClaims.add(key);
      const claimId=claimIds.get(key);
      if(claimId)await tx.all("INSERT INTO audio_link_blocks(claim_id,reason) VALUES(?,?)",[claimId,reason]);
    }
    const linked = new Set<string>();
    for (const link of eligible) {
      linked.add(link.fromId);
      linked.add(link.toId);
      await saveAudioLink(tx, conversation.family_id, { ...link, id: randomUUID(), claimId: claimIds.get(link.claimKey)! }, byKey);
    }
    for (const link of proposals.filter((r) => conflictedClaims.has(r.claimKey))) {
      for (const id of [link.fromId, link.toId]) {
        if (createdIds.has(id) && !linked.has(id) && !proposedIds.has(id)) {
          await tx.all("INSERT INTO conversation_pending_people(person_id,conversation_id) VALUES(?,?) ON CONFLICT DO NOTHING", [id, conversationId]);
          proposedIds.add(id);
        }
      }
    }
    for (const key of conflictedClaims) await tx.all(
      "UPDATE claims SET certainty='contradictory' WHERE id=?",
      [claimIds.get(key)],
    );
    for (const e of extraction.events) {
      const id = randomUUID();
      let certainty = e.certainty;
      const uniqueEvent=["nacimiento","fallecimiento","muerte","defuncion","birth","death","nacio","murio","fallecio"].includes(normalizeName(e.type));
      if (e.year !== null && (!uniqueEvent||e.personKeys.length===1) && !["approximate","inferred"].includes(e.certainty)) {
        const prior = await tx.all(
          "SELECT DISTINCT ev.*, ep.person_id FROM events ev JOIN event_people ep ON ep.event_id=ev.id JOIN conversations c ON c.id=ev.conversation_id WHERE c.family_id=? AND ev.year IS NOT NULL AND ev.year<>? AND ev.certainty NOT IN ('approximate','inferred') AND (?=0 OR (SELECT COUNT(*) FROM event_people WHERE event_id=ev.id)=1)",
          [conversation.family_id, e.year,uniqueEvent?1:0],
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
      for (const personId of new Set(e.personKeys.map((key) => personIds.get(key))))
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
      [extraction.summary + (conflictedClaims.size ? "\n\nAlgunos parentescos no se añadieron al árbol porque son incompatibles con los vínculos registrados. Revisa los datos marcados como versiones diferentes." : ""), json(extraction), extraction.title?.trim().slice(0, 180) || "", extraction.title?.trim().slice(0, 180) || "", conversationId],
    );
    const originals=await tx.all("SELECT transcript FROM interview_originals WHERE conversation_id=? ORDER BY position",[conversationId]);
    if(originals.length){
      const report=compareTurns(originals.map(t=>t.transcript?parse(t.transcript):null),segments);
      await tx.all("INSERT INTO interview_comparisons(conversation_id,report) VALUES(?,?)",[conversationId,json(report)]);
      await tx.all("UPDATE interview_originals SET transcript=NULL WHERE conversation_id=?",[conversationId]);
    }
    if(segments.length) await scheduleTree(tx,conversation.family_id);
    await discardTemporaryAudio(tx,conversationId);
    await tx.all("DELETE FROM audio_progress WHERE conversation_id=?",[conversationId]);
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
    if((await tx.all("SELECT id FROM document_relationships WHERE family_id=? AND ((person_a=? AND person_b=?) OR (person_a=? AND person_b=?))",[familyId,sourceId,targetId,targetId,sourceId])).length)
      throw new FamilyConflict("Un documento relaciona estas dos personas. Revisa sus citas antes de unirlas.");
    const records = await recordedRelations(tx, familyId, true);
    const remaining = records.filter((r) => r.fromId !== sourceId && r.toId !== sourceId);
    for (const row of records.filter((r) => r.fromId === sourceId || r.toId === sourceId)) {
      if (row.fromId === targetId || row.toId === targetId)
        throw new FamilyConflict("No se pueden unir personas vinculadas entre sí. Revisa el parentesco.");
      const link = { ...row, fromId: row.fromId === sourceId ? targetId : row.fromId, toId: row.toId === sourceId ? targetId : row.toId };
      const reason = familyLinkError(remaining, link);
      if (reason) throw new FamilyConflict(reason);
      remaining.push(link);
    }
    const overrides = await tx.all("SELECT person_id,gender FROM person_genders WHERE person_id IN (?,?)", [sourceId,targetId]);
    if (overrides.length === 2 && overrides[0].gender !== overrides[1].gender)
      throw new FamilyConflict("Las fichas tienen géneros distintos. Revísalos antes de unirlas.");
    if (overrides.length === 1 && overrides[0].person_id === sourceId)
      await tx.all("UPDATE person_genders SET person_id=? WHERE person_id=?", [targetId,sourceId]);
    const birthdays = await tx.all("SELECT person_id, CAST(birth_date AS TEXT) AS date FROM person_birthdays WHERE person_id IN (?,?)", [sourceId,targetId]);
    if (birthdays.length === 2 && birthdays[0].date !== birthdays[1].date)
      throw new FamilyConflict("Las fichas tienen fechas de nacimiento distintas. Revísalas antes de unirlas.");
    if (birthdays.length === 1 && birthdays[0].person_id === sourceId)
      await tx.all("UPDATE person_birthdays SET person_id=? WHERE person_id=?", [targetId,sourceId]);
    await tx.all("UPDATE document_context SET perspective_id=? WHERE perspective_id=?",[targetId,sourceId]);
    await tx.all("UPDATE segment_speakers SET person_id=?, revision=revision+1 WHERE person_id=?",[targetId,sourceId]);
    await tx.all("INSERT INTO conversation_participants(conversation_id,person_id) SELECT conversation_id,? FROM conversation_participants WHERE person_id=? ON CONFLICT DO NOTHING",[targetId,sourceId]);
    await tx.all("UPDATE conversation_speakers SET person_id=?, revision=revision+1 WHERE person_id=? AND conversation_id IN (SELECT id FROM conversations WHERE family_id=?)", [targetId, sourceId, familyId]);
    await tx.all("UPDATE family_reference_people SET person_id=? WHERE person_id=? AND family_id=?", [targetId, sourceId, familyId]);
    await tx.all("UPDATE manual_relationships SET person_a=? WHERE person_a=? AND family_id=?", [targetId, sourceId, familyId]);
    await tx.all("UPDATE manual_relationships SET person_b=? WHERE person_b=? AND family_id=?", [targetId, sourceId, familyId]);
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
    for (const row of await tx.all(
      "SELECT document_id FROM document_people WHERE person_id=?",
      [sourceId],
    )){
      await captureDetections(tx,row.document_id);
      await tx.all("UPDATE document_detections SET target_id=?,decision='merged' WHERE document_id=? AND target_id=?",[targetId,row.document_id,sourceId]);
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
    await consolidateMergedAudioLinks(tx, familyId, targetId, await recordedRelations(tx, familyId, true));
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
