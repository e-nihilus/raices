import type { Person } from "@raices/shared";
import {
  familyLinkError,
  normalizeName,
  relationshipIdentityKey,
  type Change,
  type Relationship,
  type TreeReview,
} from "@raices/shared";
import { randomUUID } from "node:crypto";
import { saveAudioLink } from "./audio-links.ts";
import type { Sql } from "./db.ts";
import { claimStamp, evidenceKey, fingerprint } from "./evidence.ts";
import { type Testimony } from "./global-tree.ts";
import {
  FamilyConflict,
  personFrom,
  recordedRelations,
  visibleTreePeople,
} from "./store.ts";
import { familySources, sourceStamp, type Proposal } from "./tree-sources.ts";

async function acceptProposal(
  db: Sql,
  family: string,
  item: Proposal,
  names: string[],
  matches: Person[][],
  refs: NonNullable<Proposal["citations"]>,
) {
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
        fact: (item.from + " " + item.type + " de " + item.to).slice(0, 180),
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
      await acceptProposal(db, family, item, names, matches, refs);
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
