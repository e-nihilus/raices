import {
  directionIssue,
  normalizeName,
  type Extraction,
  type Segment,
} from "@raices/shared";
import { validateConversationEvidence } from "./ai.ts";
import type { Sql } from "./db.ts";
import { connect, type Reasoner, type Testimony } from "./global-tree.ts";
import { quotaError, withQuota } from "./quota.ts";
import { recordedRelations, visibleTreePeople } from "./store.ts";
import type { RebuildOutputs, RebuildRun } from "./tree-jobs.ts";
import { familySources, sourceStamp, type Proposal } from "./tree-sources.ts";

function candidates(facts: Extraction) {
  const names = new Map(facts.people.map((p) => [p.key, p.name.trim()]));
  const proposals: Proposal[] = [];
  const linked = new Set<string>();
  for (const link of facts.relationships) {
    const claim = facts.claims.find((c) => c.key === link.claimKey);
    const from = names.get(link.fromKey),
      to = names.get(link.toKey);
    if (
      !claim ||
      !from ||
      !to ||
      claim.certainty === "contradictory" ||
      directionIssue(claim.quote, from, to, link.type)
    )
      continue;
    linked.add(link.fromKey);
    linked.add(link.toKey);
    proposals.push({
      from,
      to,
      type: link.type,
      segmentId: claim.segmentId,
      quote: claim.quote,
      statement: claim.statement,
    });
  }
  for (const [key, from] of names) {
    if (linked.has(key)) continue;
    const claim = facts.claims.find(
      (c) =>
        c.personKey === key &&
        c.certainty !== "contradictory" &&
        normalizeName(c.quote).includes(normalizeName(from)),
    );
    if (claim)
      proposals.push({
        from,
        segmentId: claim.segmentId,
        quote: claim.quote,
        statement: claim.statement,
      });
  }
  return proposals;
}

export type Analyzer = (
  segments: Segment[],
  people: Awaited<ReturnType<typeof visibleTreePeople>>,
  links: Awaited<ReturnType<typeof recordedRelations>>,
) => Promise<Extraction>;

export async function analyzeFamily(
  db: Sql,
  { family, token, jobs, full }: RebuildRun,
  current: () => Promise<boolean>,
  analyze: Analyzer,
  reason?: Reasoner,
  verify?: Parameters<typeof connect>[4],
) {
  // A cross-conversation prompt can contain material from several uploaders.
  const managers = await db.all(
    "SELECT DISTINCT m.manager FROM media_permissions m JOIN conversations c ON c.id=m.conversation_id WHERE c.family_id=? AND c.status='ready' ORDER BY m.manager",
    [family],
  );
  const [owner, ...others] = managers.map((row) => String(row.manager));
  const withOwners = <T>(operation: string, work: () => Promise<T>) =>
    withQuota(db, owner ?? family, operation, work, others);
  const people = await visibleTreePeople(db, family);
  const links = await recordedRelations(db, family);
  const sources = await familySources(db, family);
  const segments: Testimony[] = [];
  const outputs: RebuildOutputs = new Map();
  for (const job of jobs.sort((a, b) =>
    a.conversation_id.localeCompare(b.conversation_id),
  )) {
    const id = job.conversation_id;
    const rows = sources.get(id) ?? [];
    for (const row of rows) segments.push(row);
    const stamp = sourceStamp(rows);
    const previous: Proposal[] =
      job.fingerprint === stamp ? JSON.parse(job.proposals) : [];
    const output = {
      stamp,
      items: previous.filter((p) => !p.citations),
      failed: false,
    };
    outputs.set(id, output);
    if (full) {
      if (!(await current())) return;
      try {
        const facts = await withOwners(token + ":" + id, () =>
          analyze(rows, people, links),
        );
        output.items = candidates(validateConversationEvidence(facts, rows));
      } catch (error) {
        if (quotaError(error)) throw error;
        output.failed = true;
      }
    }
  }
  const bySegment = new Map(segments.map((s) => [s.id, s]));
  const connections = await withOwners(token, () =>
    connect(segments, people, links, reason, verify, current),
  );
  for (const link of connections) {
    const refs = link.citations.map((c) => {
      const s = bySegment.get(c.segmentId)!;
      return {
        ...c,
        conversationId: s.conversationId,
        stamp: outputs.get(s.conversationId)!.stamp,
      };
    });
    const first = refs[0];
    outputs.get(first.conversationId)!.items.unshift({
      from: link.from,
      to: link.to,
      type: link.type,
      statement: link.reason,
      quote: first.quote,
      segmentId: first.segmentId,
      citations: refs,
    });
  }

  return outputs;
}
