import { audioReview } from "./audio-review";
import type { Claim, Conversation } from "@raices/shared";

export function readDeferrals(raw: string | null) {
  const values: unknown = JSON.parse(raw ?? "[]");
  if (
    !Array.isArray(values) ||
    !values.every((id) => typeof id === "string" && id.length > 0)
  )
    throw Error("Lista de aplazamientos no válida.");
  return new Set<string>(values);
}

export function reviewQueue(
  memories: readonly (Pick<Conversation, "claims"> & Partial<Conversation>)[],
  ids: ReadonlySet<string>,
) {
  const active: Claim[] = [],
    deferred: Claim[] = [];
  for (const memory of memories) {
    const { reasons } = audioReview(memory);
    for (const claim of memory.claims) {
      if (
        claim.certainty === "confirmed" ||
        (!reasons.has(claim.id) && !ids.has(claim.id))
      )
        continue;
      (ids.has(claim.id) ? deferred : active).push(claim);
    }
  }
  return { active, deferred };
}
