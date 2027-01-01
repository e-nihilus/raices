import test from "node:test";
import assert from "node:assert/strict";
import type { Conversation, Claim } from "@raices/shared";
import { reviewQueue } from "../../mobile/src/lib/review-queue.ts";
import { reviewInbox } from "../../mobile/src/lib/review-inbox.ts";
import { openDoubts } from "../../mobile/src/lib/saved-memory.ts";
const text = "Ana vivió en Jaén en 1950.";
const claim: Claim = {
  id: "a",
  conversationId: "c",
  personId: "ana",
  segmentId: "s",
  certainty: "pending",
  statement: text,
  quote: text,
};
const memory: Conversation = {
  id: "c",
  title: "Recuerdo",
  createdAt: "",
  duration: 20,
  status: "ready",
  summary: "",
  bookmarks: [],
  error: null,
  segments: [{ id: "s", text, speaker: "Voz 1", start: 0, end: 10 }],
  claims: [claim],
  events: [
    {
      id: "e",
      conversationId: "c",
      type: "residencia",
      description: "Vida en Jaén",
      year: 1950,
      place: "Jaén",
      certainty: "pending",
      personIds: ["ana"],
      claimIds: ["a"],
    },
  ],
};
const inbox = (c: Conversation) =>
  reviewInbox({ conversations: [c], people: [] }, new Set()).filter(
    (t) => t.state === "pending",
  );
test("testimonio directo con evento se guarda sin pedir confirmación ni identificar una voz irrelevante", () => {
  assert.deepEqual(reviewQueue([memory], new Set()).active, []);
  assert.deepEqual(openDoubts(memory), []);
  assert.deepEqual(inbox(memory), []);
  assert.equal(claim.certainty, "pending");
});
test("solo aparece el dato incierto del audio y se conserva la razón", () => {
  for (const patch of [
    { certainty: "approximate" },
    { certainty: "contradictory" },
    { certainty: "inferred" },
    { quote: "No está en la fuente" },
    { blockReason: "Ciclo" },
    { statement: "Ana vivió en 1930" },
    { statement: "Creo que Ana vivió en Jaén" },
  ] as Partial<Claim>[]) {
    const extra = { ...claim, id: "b", ...patch };
    const c = { ...memory, claims: [claim, extra] };
    assert.deepEqual(reviewQueue([c], new Set()).active, [extra]);
    assert.deepEqual(
      inbox(c).map((t) => t.claim),
      ["b"],
    );
    assert.ok(inbox(c)[0].reason);
    assert.equal(openDoubts(c).length, 1);
  }
});
test("un evento contradictorio genera una sola duda y conserva el aplazamiento", () => {
  const c: Conversation = {
    ...memory,
    events: [{ ...memory.events[0], certainty: "contradictory" }],
  };
  assert.equal(openDoubts(c).length, 1);
  assert.equal(inbox(c)[0].category, "conflict");
  assert.deepEqual(reviewQueue([c], new Set(["a"])), {
    active: [],
    deferred: [claim],
  });
});
test("la primera persona solo pide identificar la voz una vez", () => {
  const quote = "Mi padre vivió en Jaén.";
  const c = {
    ...memory,
    segments: [{ ...memory.segments[0], text: quote }],
    claims: ["a", "b"].map((id) => ({ ...claim, id, quote, statement: quote })),
  };
  assert.deepEqual(
    inbox(c).map((t) => t.category),
    ["voice"],
  );
  assert.equal(openDoubts(c).length, 1);
  assert.deepEqual(
    inbox({
      ...c,
      speakers: [{ label: "Voz 1", personId: "ana", revision: 1 }],
    }),
    [],
  );
});
