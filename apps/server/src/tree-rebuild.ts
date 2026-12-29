import {withQuota,quotaError} from "./quota.ts";
import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import { connect, type Reasoner, type Testimony } from "./global-tree.ts";
import { saveAudioLink } from "./audio-links.ts";
import { z } from "zod";
import {
  directionIssue,
  type Change,
  type Relationship,
  relationshipIdentityKey,
  familyLinkError,
  normalizeName,
  type Extraction,
  type Segment,
  type TreeReview,
} from "@raices/shared";
import { extract, validateConversationEvidence } from "./ai.ts";
import type { Sql } from "./db.ts";
import { fingerprint, claimStamp, evidenceKey } from "./evidence.ts";
import {
  FamilyConflict,
  scheduleTree,
  lockFamily,
  recordedRelations,
  visibleTreePeople,
  personFrom,
} from "./store.ts";

type Proposal = {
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
const active = "status IN ('queued','running')";
export async function queueRebuild(db: Sql, family: string) {
  await db.transaction(async (tx) => {
    await lockFamily(tx, family);
    if (
      (
        await tx.all(
          `SELECT 1 FROM tree_rebuilds WHERE ${active} AND conversation_id IN (SELECT id FROM conversations WHERE family_id=?) LIMIT 1`,
          [family],
        )
      ).length
    )
      return;
    await scheduleTree(tx, family, true);
  });
}

// A single query gives all recordings the same snapshot of corrected text and voices.
async function familySources(db: Sql, family: string) {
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
const sourceStamp = (rows: Testimony[]) =>
  fingerprint(rows.map(({ conversationId, ...fields }) => fields));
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

type Analyzer = (
  segments: Segment[],
  people: Awaited<ReturnType<typeof visibleTreePeople>>,
  links: Awaited<ReturnType<typeof recordedRelations>>,
) => Promise<Extraction>;

async function claimFamily(db: Sql) {
  return db.transaction(async (tx) => {
    const now = new Date().toISOString();
    const [next] = await tx.all(
      `SELECT j.token,c.family_id FROM tree_rebuilds j JOIN conversations c ON c.id=j.conversation_id WHERE j.status='queued' OR (j.status='running' AND j.lease_until<?) ORDER BY c.created_at,c.id LIMIT 1`,
      [now],
    );
    if (!next) return;
    await lockFamily(tx, next.family_id);
    const full = !next.token.startsWith("auto:");
    const token = (full ? "full:" : "auto:") + randomUUID();
    const jobs = await tx.all(
      `UPDATE tree_rebuilds SET status='running',token=?,lease_until=?
    WHERE token=? AND (status='queued' OR (status='running' AND lease_until<?))
    AND conversation_id IN (SELECT id FROM conversations WHERE family_id=?)
    RETURNING conversation_id,fingerprint,proposals`,
      [
        token,
        new Date(Date.now() + 1800000).toISOString(),
        next.token,
        now,
        next.family_id,
      ],
    );
    if (jobs.length)
      return { jobs, token, full, family: next.family_id as string };
  });
}
export async function processRebuild(
  db: Sql,
  analyze: Analyzer = (segments, people, links) =>
    extract(segments, people, links, "standard", undefined, true),
  reason?: Reasoner,
  verify?: Parameters<typeof connect>[4],
) {
  const run = await claimFamily(db);
  if (!run) return false;
  const { family, token, jobs, full } = run;
  const current = async () =>
    !!(
      await db.all("SELECT 1 FROM tree_rebuilds WHERE token=? LIMIT 1", [token])
    ).length;
  const heartbeat = setInterval(
    () =>
      void db
        .all(
          "UPDATE tree_rebuilds SET lease_until=? WHERE token=? AND status='running'",
          [new Date(Date.now() + 1800000).toISOString(), token],
        )
        .catch(() => {}),
    60000,
  );
  try {
    // A cross-conversation prompt can contain material from several uploaders.
    const managers = await db.all("SELECT DISTINCT m.manager FROM media_permissions m JOIN conversations c ON c.id=m.conversation_id WHERE c.family_id=? AND c.status='ready' ORDER BY m.manager",[family]);
    const [owner,...others] = managers.map(row=>String(row.manager));
    const withOwners = <T>(operation:string, work:()=>Promise<T>) =>
      withQuota(db,owner??family,operation,work,others);
    const people = await visibleTreePeople(db, family);
    const links = await recordedRelations(db, family);
    const sources = await familySources(db, family);
    const segments: Testimony[] = [];
    const outputs = new Map<
      string,
      { stamp: string; items: Proposal[]; failed: boolean }
    >();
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
        if (!(await current())) return true;
        try {
          const facts = await withOwners(token+":"+id,()=>analyze(rows, people, links));
          output.items = candidates(validateConversationEvidence(facts, rows));
        } catch(error) {
          if(quotaError(error))throw error;
          output.failed = true;
        }
      }
    }
    const bySegment = new Map(segments.map((s) => [s.id, s]));
    const connections = await withOwners(token,()=>connect(
      segments,
      people,
      links,
      reason,
      verify,
      current,
    ));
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
    await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      const active = await tx.all(
        "SELECT conversation_id FROM tree_rebuilds WHERE token=? AND status='running'",
        [token],
      );
      if (active.length !== jobs.length) return;
      for (const [id, output] of outputs) {
        await tx.all(
          "UPDATE tree_rebuilds SET status=?,proposals=?,fingerprint=?,lease_until=NULL WHERE conversation_id=? AND token=?",
          [
            output.failed ? "failed" : "done",
            JSON.stringify(output.items),
            output.stamp,
            id,
            token,
          ],
        );
      }
    });
  } catch (error) {
    const denied=quotaError(error);
    if(denied){
      await db.all("UPDATE tree_rebuilds SET lease_until=? WHERE token=? AND status='running'",[new Date(denied.retryAt).toISOString(),token]);
      return true;
    }
    await db.all(
      "UPDATE tree_rebuilds SET status='failed',lease_until=NULL WHERE token=? AND status='running'",
      [token],
    );
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}

// Recompute the preview inside the write transaction. Never replace a recorded
// pair, guess between homonyms, or apply a preview after the source changed.
export async function reviewTree(
  db: Sql,
  family: string,
  decision?: { id: string; accept: boolean },
) {
  const result: TreeReview = { total: 0, pending: 0, failed: 0, proposals: [] };
  const jobs = await db.all(
    "SELECT j.*,c.title FROM tree_rebuilds j JOIN conversations c ON c.id=j.conversation_id WHERE c.family_id=? ORDER BY c.created_at,c.id",
    [family],
  );
  result.total = jobs.length;
  result.pending = jobs.filter(
    (j) => j.status === "running" || j.status === "queued",
  ).length;
  result.failed = jobs.filter((j) => j.status === "failed").length;
  if (!decision && (result.pending || !jobs.length)) return result;
  const dismissed = new Set<string>(
    jobs.flatMap((j) => JSON.parse(j.dismissed)),
  );
  const people = await visibleTreePeople(db, family);
  const visible = new Set(people.map((p) => p.id));
  const all = (
    await db.all("SELECT * FROM people WHERE family_id=?", [family])
  ).map(personFrom);
  const links = await recordedRelations(db, family);
  // A corrected or disputed citation must not produce a second version
  // of a fact the family already reviewed, even if a name changed.
  const protectedClaims = await db.all(
    `SELECT a.segment_id,a.quote,o.quote AS original
    FROM claims a JOIN conversations c ON c.id=a.conversation_id
    JOIN source_claims o ON o.id=a.id
    WHERE c.family_id=? AND (a.quote<>o.quote OR a.statement<>o.statement OR a.certainty='contradictory'
      OR EXISTS(SELECT 1 FROM audio_link_blocks b WHERE b.claim_id=a.id))`,
    [family],
  );
  for (const row of await db.all(
    `SELECT a.segment_id,a.quote,e.annotation FROM evidence_reviews e JOIN claims a ON a.id=e.audio_claim WHERE e.family_id=?`,
    [family],
  )) {
    const note = JSON.parse(row.annotation);
    if (note.review === "contradictory" || note.reasoning === "hypothesis")
      protectedClaims.push(row);
  }
  const retiredNames = new Set<string>();
  for (const row of await db.all(
    "SELECT changes FROM correction_history WHERE family_id=?",
    [family],
  )) {
    for (const change of JSON.parse(row.changes) as Change[]) {
      if (change.table === "people" && change.field === "name")
        retiredNames.add(normalizeName(change.before));
    }
  }
  const sources = await familySources(db, family);
  const valid = new Map<
    string,
    {
      title: string;
      stamp: string;
      segments: Testimony[];
    }
  >();
  const entries: {
    job: (typeof jobs)[number];
    item: Proposal;
    items: Proposal[];
  }[] = [];
  for (const job of jobs) {
    if (job.status !== "done") continue;
    const rows = sources.get(job.conversation_id) ?? [];
    const stamp = sourceStamp(rows);
    if (stamp !== job.fingerprint) {
      result.failed++;
      continue;
    }
    valid.set(job.conversation_id, { title: job.title, stamp, segments: rows });
    const items: Proposal[] = JSON.parse(job.proposals);
    for (const item of items) entries.push({ job, item, items });
  }
  const seen = new Set<string>();
  // Prefer evidence from multiple recordings over a duplicate single-source proposal.
  entries.sort(
    (a, b) => (b.item.citations?.length ?? 1) - (a.item.citations?.length ?? 1),
  );
  for (const { job, item, items } of entries) {
    const refs = item.citations ?? [
      {
        conversationId: job.conversation_id,
        quote: item.quote,
        segmentId: item.segmentId,
        stamp: job.fingerprint,
      },
    ];
    if (
      refs.some((ref) => {
        const source = valid.get(ref.conversationId);
        return (
          !source ||
          source.stamp !== ref.stamp ||
          !source.segments.some(
            (s) => s.id === ref.segmentId && s.text.includes(ref.quote),
          ) ||
          protectedClaims.some(
            (c) =>
              c.segment_id === ref.segmentId &&
              [c.quote, c.original].some(
                (q) => q && (q.includes(ref.quote) || ref.quote.includes(q)),
              ),
          )
        );
      })
    )
      continue;
    const names = item.to ? [item.from, item.to] : [item.from];
    const dismissal = fingerprint([
      names.map(normalizeName),
      normalizeName(item.type ?? ""),
    ]);
    const canonical = item.to
      ? fingerprint(
          relationshipIdentityKey({
            fromId: normalizeName(item.from),
            toId: normalizeName(item.to),
            type: item.type!,
          }),
        )
      : dismissal;
    if (dismissed.has(dismissal) || dismissed.has(canonical)) continue;
    const matches = names.map((name) =>
      all.filter((p) =>
        [p.name, ...p.aliases].some(
          (n) => normalizeName(n) === normalizeName(name),
        ),
      ),
    );
    if (
      matches.some(
        (m) => m.length > 1 || (m.length === 1 && !visible.has(m[0].id)),
      )
    )
      continue;
    if (
      names.some(
        (n, i) => !matches[i].length && retiredNames.has(normalizeName(n)),
      )
    )
      continue;
    const ids = matches.map(
      (m, i) => m[0]?.id ?? "new:" + normalizeName(names[i]),
    );
    const [fromId, toId] = ids;
    if (!toId && matches[0].length) continue;
    if (
      toId &&
      (links.some((r) => ids.includes(r.fromId) && ids.includes(r.toId)) ||
        familyLinkError(links, { fromId, toId, type: item.type! }))
    )
      continue;
    const key = item.type
      ? relationshipIdentityKey({ fromId, toId, type: item.type })
      : JSON.stringify(ids);
    if (seen.has(key)) continue;
    seen.add(key);
    const labels = matches.map((m, i) => m[0]?.name ?? names[i]);
    const id = fingerprint([
      job.token,
      job.conversation_id,
      job.fingerprint,
      item,
      ids,
      labels,
    ]);
    result.proposals.push({
      id,
      title: job.title,
      conversationId: job.conversation_id,
      quote: item.quote,
      ...(item.citations && {
        reason: item.statement,
        citations: refs.map((ref) => {
          const row = valid.get(ref.conversationId)!;
          const s = row.segments.find((s) => s.id === ref.segmentId)!;
          return {
            conversationId: ref.conversationId,
            segmentId: ref.segmentId,
            title: row.title,
            quote: ref.quote,
            start: s.start,
            speaker: s.assigned ?? s.speaker,
          };
        }),
      }),
      from: labels[0],
      to: labels[1],
      type: item.type,
      newPeople: names.filter((_, i) => !matches[i].length),
    });
    if (decision?.id !== id) continue;
    if (decision.accept) {
      const resolved: string[] = [];
      for (const [i, name] of names.entries()) {
        const person = matches[i][0]?.id ?? randomUUID();
        if (!matches[i].length)
          await db.all("INSERT INTO people(id,family_id,name) VALUES(?,?,?)", [
            person,
            family,
            name,
          ]);
        resolved.push(person);
      }
      const byKey = new Map<string, Relationship>();
      for (const ref of refs) {
        const claim = randomUUID();
        const statement = item.citations
          ? `Parentesco inferido de varias conversaciones. ${item.from} es ${item.type} de ${item.to}.`
          : item.statement;
        await db.all(
          "INSERT INTO claims(id,conversation_id,person_id,segment_id,quote,statement,certainty) VALUES(?,?,?,?,?,?,?)",
          [
            claim,
            ref.conversationId,
            resolved[0],
            ref.segmentId,
            ref.quote,
            statement,
            item.citations ? "inferred" : "pending",
          ],
        );
        if (item.citations) {
          const note = {
            reasoning: "inferred",
            review: "pending",
            origin: "",
            fact: (item.from + " " + item.type + " de " + item.to).slice(
              0,
              180,
            ),
            stamp: claimStamp(statement, ref.quote, resolved[0]),
          };
          await db.all(
            "INSERT INTO evidence_reviews(id,family_id,audio_claim,annotation) VALUES(?,?,?,?)",
            [evidenceKey("audio", claim), family, claim, JSON.stringify(note)],
          );
        }
        if (item.to)
          await saveAudioLink(
            db,
            family,
            {
              id: randomUUID(),
              fromId: resolved[0],
              toId: resolved[1],
              type: item.type!,
              claimId: claim,
            },
            byKey,
          );
      }
    } else {
      await db.all(
        "UPDATE tree_rebuilds SET dismissed=? WHERE conversation_id=?",
        [
          JSON.stringify([
            ...new Set([...JSON.parse(job.dismissed), dismissal, canonical]),
          ]),
          job.conversation_id,
        ],
      );
    }
    await db.all(
      "UPDATE tree_rebuilds SET proposals=? WHERE conversation_id=?",
      [JSON.stringify(items.filter((p) => p !== item)), job.conversation_id],
    );
    return result;
  }
  if (decision)
    throw new FamilyConflict(
      "La propuesta cambió. Actualiza la lista antes de continuar.",
    );
  return result;
}
// Remove cross-source excerpts from surviving rows before deleting a recording.
// Supersede any worker still holding that transcript in memory.
export async function forgetTreeSource(tx: Sql, family: string, id: string) {
  const rows = await tx.all(
    "SELECT j.* FROM tree_rebuilds j JOIN conversations c ON c.id=j.conversation_id WHERE c.family_id=?",
    [family],
  );
  for (const row of rows) {
    const items: Proposal[] = JSON.parse(row.proposals);
    const remaining = items.filter(
      (item) => !item.citations?.some((ref) => ref.conversationId === id),
    );
    if (remaining.length !== items.length)
      await tx.all(
        "UPDATE tree_rebuilds SET proposals=? WHERE conversation_id=?",
        [JSON.stringify(remaining), row.conversation_id],
      );
  }
  if (rows.some((r) => r.status === "running" || r.status === "queued"))
    await scheduleTree(tx, family);
}
export function rebuildRoutes(app: Express, db: Sql) {
  app.use("/tree/rebuild", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/tree/rebuild", async (_req, res) => {
    res.json(await reviewTree(db, res.locals.familyId));
  });
  app.post(
    "/tree/rebuild",
    rateLimit({ windowMs: 60000, limit: 3 }),
    async (_req, res) => {
      if (!process.env.OPENAI_API_KEY)
        return res
          .status(503)
          .json({ error: "Falta configurar la IA para reconstruir el árbol." });
      await queueRebuild(db, res.locals.familyId);
      res.json(await reviewTree(db, res.locals.familyId));
    },
  );
  app.post("/tree/rebuild/review", async (req, res) => {
    const decision = z
      .strictObject({ id: z.string(), accept: z.boolean() })
      .parse(req.body);
    const family = res.locals.familyId;
    await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      await reviewTree(tx, family, decision);
    });
    res.json(await reviewTree(db, family));
  });
}
