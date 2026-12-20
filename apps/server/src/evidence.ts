import { createHash } from "node:crypto";
import {
  normalizeName,
  type Library,
  type EvidenceInfo,
  type EvidenceNote,
} from "@raices/shared";
import type { Sql } from "./db.ts";

export const fingerprint = (input: unknown) =>
  createHash("sha256").update(JSON.stringify(input)).digest("hex");
export const evidenceKey = (kind: string, id: string) => kind + ":" + id;
const normalized = (value: string) =>
  normalizeName(value)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const claimStamp = (
  statement: string,
  quote: string,
  personId: string | null,
) => fingerprint([statement, quote, personId]);

// Only an explicit review can declare two origins independent. A shared
// recording, copied quotation or common origin collapses them transitively.
export async function annotateEvidence(db: Sql, family: string, data: Library) {
  const notes = new Map(
    (
      await db.all(
        "SELECT id,annotation FROM evidence_reviews WHERE family_id=?",
        [family],
      )
    ).map((r) => [r.id, r.annotation]),
  );
  type Entry = {
    info: EvidenceInfo;
    source: EvidenceInfo["related"][number];
    keys: string[];
    eligible: boolean;
  };
  const groups = new Map<string, Entry[]>();
  for (const item of [...data.conversations, ...(data.documents ?? [])]) {
    const kind = "segments" in item ? "audio" : "document";
    const sourceText =
      "segments" in item
        ? item.segments.map((s) => s.originalText ?? s.text).join(" ")
        : (item.originalText ?? item.text);
    const sourceDigest = sourceText && fingerprint(normalized(sourceText));
    for (const claim of item.claims) {
      const key = evidenceKey(kind, claim.id);
      const raw = notes.get(key);
      const stored: (EvidenceNote & { stamp: string }) | undefined = raw
        ? JSON.parse(raw)
        : undefined;
      const stale = stored
        ? stored.stamp !==
          claimStamp(claim.statement, claim.quote, claim.personId)
        : claim.originalStatement != null || claim.originalQuote != null;
      const info: EvidenceInfo = {
        kind,
        stale,
        annotated: !!stored,
        reasoning:
          stored?.reasoning ??
          (claim.certainty === "inferred" ? "inferred" : "direct"),
        review:
          claim.certainty === "contradictory"
            ? "contradictory"
            : stale
              ? "pending"
              : (stored?.review ??
                (claim.certainty === "confirmed" ? "supported" : "pending")),
        fact: stored?.fact ?? "",
        origin: stored?.origin ?? "",
        independent: 0,
        related: [],
      };
      claim.evidence = info;
      const fact = normalized(info.fact);
      if (!fact) continue;
      const segmentId = "segmentId" in claim ? claim.segmentId : undefined;
      const segment =
        "segments" in item
          ? item.segments.find((s) => s.id === segmentId)
          : undefined;
      const original =
        "segments" in item
          ? (segment?.originalText ?? segment?.text)
          : (item.originalText ?? item.text);
      const quote = claim.originalQuote ?? claim.quote;
      const keys = [kind + ":" + item.id];
      if ("identicalFiles" in item)
        for(const id of item.identicalFiles??[])keys.push("document:"+id);
      if (sourceDigest) keys.push("content:" + sourceDigest);
      if (normalized(info.origin))
        keys.push("origin:" + normalized(info.origin));
      if (normalized(quote)) keys.push("quote:" + normalized(quote));
      const entry: Entry = {
        info,
        source: {
          title: item.title,
          kind,
          id: item.id,
          claimId: claim.id,
          segmentId,
        },
        keys,
        eligible:
          !!normalized(info.origin) &&
          !!normalized(quote) &&
          !!original?.includes(quote) &&
          info.review === "supported" &&
          info.reasoning === "direct" &&
          !stale,
      };
      if (!groups.has(fact)) groups.set(fact, []);
      groups.get(fact)!.push(entry);
    }
  }
  for (const entries of groups.values()) {
    const parents = new Map<string, string>();
    function root(key: string): string {
      while (parents.has(key)) key = parents.get(key)!;
      return key;
    }
    for (const { keys } of entries) {
      for (const k of keys.slice(1)) {
        const a = root(keys[0]),
          b = root(k);
        if (a !== b) parents.set(b, a);
      }
    }
    const eligible = entries.filter((e) => e.eligible);
    const count = new Set(eligible.map((e) => root(e.keys[0]))).size;
    for (const e of entries) {
      e.info.independent = e.eligible ? count : 0;
      e.info.related = entries.filter((x) => x !== e).map((x) => x.source);
    }
  }
}
