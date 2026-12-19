import { randomUUID } from "node:crypto";
import { relationshipIdentityKey, type Relationship } from "@raices/shared";
import type { Sql } from "./db.ts";

type Anchor = Pick<Relationship, "id" | "fromId" | "toId">;

async function anchorOf(db: Sql, link: Anchor): Promise<Anchor> {
  const [citation] = await db.all("SELECT anchor_id,reversed FROM audio_relationship_citations WHERE id=?", [link.id]);
  if (!citation) return link;
  return { id: citation.anchor_id, fromId: citation.reversed ? link.toId : link.fromId, toId: citation.reversed ? link.fromId : link.toId };
}

// Each quotation has its own direction and wording, even if it describes
// an existing parent/child edge from the other person's perspective.
async function cite(db: Sql, link: Relationship, anchor: Anchor) {
  await db.all("INSERT INTO audio_relationship_citations(id,claim_id,anchor_id,reversed,type) VALUES(?,?,?,?,?) ON CONFLICT(claim_id,anchor_id,reversed,type) DO NOTHING",
    [link.id, link.claimId, anchor.id, Number(link.fromId !== anchor.fromId), link.type]);
}

export async function saveAudioLink(db: Sql, family: string, link: Relationship, byKey: Map<string, Relationship>) {
  const key = relationshipIdentityKey(link);
  const existing = byKey.get(key);
  if (existing) {
    if (existing.claimId === link.claimId && existing.type === link.type && existing.fromId === link.fromId) return;
    await cite(db, link, await anchorOf(db, existing));
  } else {
    await db.all("INSERT INTO relationships(id,family_id,person_a,person_b,type,claim_id) VALUES(?,?,?,?,?,?)",
      [link.id, family, link.fromId, link.toId, link.type, link.claimId]);
    byKey.set(key, link);
  }
}

// Move each citation independently so equivalent entries coalesce after an
// identity merge, including when two people described the link in reverse.
async function moveCitations(db: Sql, old: Anchor, next: Anchor) {
  for (const row of await db.all("SELECT * FROM audio_relationship_citations WHERE anchor_id=?", [old.id])) {
    await db.all("DELETE FROM audio_relationship_citations WHERE id=?", [row.id]);
    await cite(db, { id: row.id, claimId: row.claim_id, type: row.type, fromId: row.reversed ? old.toId : old.fromId, toId: row.reversed ? old.fromId : old.toId }, next);
  }
}

export async function consolidateMergedAudioLinks(db: Sql, family: string, target: string, known: Relationship[]) {
  const rows = await db.all("SELECT * FROM relationships WHERE family_id=? AND (person_a=? OR person_b=?) ORDER BY id", [family, target, target]);
  const audioIds = new Set(rows.map((row) => row.id));
  const citations = new Set((await db.all("SELECT c.id FROM audio_relationship_citations c JOIN claims cl ON cl.id=c.claim_id JOIN conversations v ON v.id=cl.conversation_id WHERE v.family_id=?", [family])).map((r) => r.id));
  const anchors = new Map(known.filter((r) => !audioIds.has(r.id) && !citations.has(r.id)).map((r) => [relationshipIdentityKey(r), r]));
  for (const row of rows) {
    const link = { id: row.id, claimId: row.claim_id, fromId: row.person_a, toId: row.person_b, type: row.type };
    const key = relationshipIdentityKey(link);
    const anchor = anchors.get(key);
    if (!anchor) { anchors.set(key, link); continue; }
    await moveCitations(db, link, anchor);
    await db.all("DELETE FROM relationships WHERE id=?", [link.id]);
    await cite(db, link, anchor);
  }
}

// If the recording or document that first supplied a link is removed, an
// independent surviving citation becomes the link's supporting record.
export async function preserveOtherCitations(db: Sql, family: string, sourceId: string, source: "audio" | "document") {
  const anchors = source === "audio"
    ? await db.all("SELECT r.* FROM relationships r JOIN claims c ON c.id=r.claim_id WHERE r.family_id=? AND c.conversation_id=?", [family, sourceId])
    : await db.all("SELECT * FROM document_relationships WHERE family_id=? AND document_id=?", [family, sourceId]);
  for (const row of anchors) {
    const [survivor] = await db.all(`SELECT c.* FROM audio_relationship_citations c JOIN claims cl ON cl.id=c.claim_id WHERE c.anchor_id=?${source === "audio" ? " AND cl.conversation_id<>?" : ""} ORDER BY c.id LIMIT 1`, source === "audio" ? [row.id, sourceId] : [row.id]);
    if (!survivor) continue;
    const old = { id: row.id, fromId: row.person_a as string, toId: row.person_b as string };
    const next = { id: survivor.id, fromId: survivor.reversed ? old.toId : old.fromId, toId: survivor.reversed ? old.fromId : old.toId };
    await db.all("DELETE FROM audio_relationship_citations WHERE id=?", [next.id]);
    await db.all("INSERT INTO relationships(id,family_id,person_a,person_b,type,claim_id) VALUES(?,?,?,?,?,?)",
      [next.id, family, next.fromId, next.toId, survivor.type, survivor.claim_id]);
    await moveCitations(db, old, next);
  }
}
