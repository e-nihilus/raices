import type { Claim } from "@raices/shared";
import { request } from "./api";

// Only confirm the version that the family member actually read.
export function confirmClaim(claim: Claim) {
  return request(`/claims/${claim.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      certainty: "confirmed",
      originalStatement: claim.statement,
      originalQuote: claim.quote,
      originalCertainty: claim.certainty,
    }),
  });
}
