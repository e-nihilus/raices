import type { Sql } from "./db.ts";
import { fingerprint } from "./evidence.ts";
import { type Testimony } from "./global-tree.ts";
export type Proposal = {
  from: string;
  to?: string;
  type?: string;
  segmentId: string;
  quote: string;
  statement: string;
  citations?: {
    conversationId: string;
    segmentId: string;
    quote: string;
    stamp: string;
  }[];
};
// A single query gives all recordings the same snapshot of corrected text and voices.
export async function familySources(db: Sql, family: string) {
  const rows = await db.all(
    `SELECT s.*,p.name AS assigned FROM conversations c
 JOIN segments s ON s.conversation_id=c.id
 LEFT JOIN segment_speakers v ON v.segment_id=s.id
 LEFT JOIN conversation_speakers a ON a.conversation_id=c.id AND a.speaker=s.speaker
 LEFT JOIN people p ON p.family_id=c.family_id AND p.id=CASE WHEN v.inherit=0 THEN v.person_id ELSE a.person_id END
 WHERE c.family_id=? AND c.status='ready' ORDER BY c.created_at,c.id,s.start_time,s.id`,
    [family],
  );
  const groups = new Map<string, Testimony[]>();
  for (const s of rows) {
    const group = groups.get(s.conversation_id) ?? [];
    group.push({
      id: s.id,
      text: s.text,
      start: s.start_time,
      end: s.end_time,
      speaker: s.speaker,
      assigned: s.assigned,
      conversationId: s.conversation_id,
    });
    groups.set(s.conversation_id, group);
  }
  return groups;
}
// Keep fingerprints compatible with individual rebuilds created before the global analysis.
export const sourceStamp = (rows: Testimony[]) =>
  fingerprint(rows.map(({ conversationId, ...fields }) => fields));
