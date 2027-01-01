import test from "node:test";
import assert from "node:assert/strict";
import type { Claim } from "@raices/shared";
import {
  reviewQueue,
  readDeferrals,
} from "../../mobile/src/lib/review-queue.ts";

const claim = (
  id: string,
  certainty: Claim["certainty"] = "pending",
): Claim => ({
  id,
  certainty,
  personId: null,
  quote: "Cita",
  statement: "Dato",
  segmentId: "s",
  conversationId: "c",
});

test("los aplazados sobreviven al reinicio sin duplicados y no incluyen datos confirmados o eliminados", () => {
  const pending = claim("a"),
    uncertain = claim("b", "approximate"),
    confirmed = claim("c", "confirmed"),
    other = claim("d", "contradictory");
  const memories = [
    { claims: [pending, uncertain, confirmed] },
    { claims: [other] },
  ];
  const ids = readDeferrals('["b","c","b","eliminado"]');
  assert.equal(ids.size, 3);
  assert.deepEqual(reviewQueue(memories, ids), {
    active: [pending, other],
    deferred: [uncertain],
  });
  ids.delete("b");
  assert.deepEqual(
    reviewQueue(memories, readDeferrals(JSON.stringify([...ids]))),
    { active: [pending, uncertain, other], deferred: [] },
  );
  assert.equal(uncertain.certainty, "approximate");
});
test("la primera lectura acepta una cuenta nueva y distingue los datos dañados", () => {
  assert.equal(readDeferrals(null).size, 0);
  for (const raw of ["", "null", "{}", '[""]', '["a",3]'])
    assert.throws(() => readDeferrals(raw));
});
