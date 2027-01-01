import assert from "node:assert/strict";
import test from "node:test";
import type { Conversation, Person } from "@raices/shared";
import {
  discoveries,
  discoveryTotals,
  minutes,
  trackDiscoveries,
} from "../../mobile/src/lib/discoveries.ts";
import { createLibraryStore } from "../../mobile/src/lib/library-store.ts";
import { offlineRequest } from "../../mobile/src/lib/library-sync.ts";

const eva: Person = { id: "p", name: "Eva", aliases: [], candidateIds: [] };
const luis = { ...eva, id: "l", name: "Luis" };
const base: Conversation = {
  id: "a",
  title: "Viaje",
  createdAt: "2026-01-01",
  duration: 61.5,
  status: "ready",
  summary: "",
  error: null,
  segments: [],
  claims: [],
  events: [],
  bookmarks: [],
};
const local: Conversation = {
  ...base,
  id: "b",
  duration: 14,
  status: "local",
  audioUri: "idb:b",
};
const initial = { syncedAt: "1", conversations: [base], people: [eva] };
const memory: Conversation = {
  ...base,
  id: "b",
  duration: 14,
  claims: [
    {
      id: "d",
      conversationId: "b",
      personId: "l",
      segmentId: "s",
      statement: "Viaje en junio",
      quote: "viaje",
      certainty: "pending",
    },
  ],
  events: [
    {
      id: "e",
      conversationId: "b",
      description: "Viaje",
      type: "trip",
      year: null,
      place: null,
      certainty: "pending",
      claimIds: ["d"],
      personIds: ["p", "l"],
    },
  ],
};
const index = new Map([eva, luis].map((p) => [p.id, p]));
test("primera descarga sin histórico, duración desconocida y grabaciones sin audio", () => {
  const first = trackDiscoveries({ people: [], conversations: [] }, initial);
  assert.equal(discoveries(first, base, index).before, undefined);
  assert.deepEqual(
    discoveryTotals({
      ...initial,
      conversations: [
        base,
        base,
        { ...local, audioUri: undefined },
        { ...base, id: "c", duration: 0 },
        { ...base, id: "d", audioAvailable: false },
        { ...base, id: "e", demo: true },
      ],
    }),
    { stories: 4, seconds: 61.5, unknown: 1, people: 1, doubts: 0 },
  );
  assert.equal(minutes(61.5), "1 min 1 s");
  assert.equal(minutes(0.5), "Menos de 1 s");
});

test("el guardado es atómico y el reanálisis conserva el origen sin sumar otras historias ni duplicar dudas", async () => {
  let json = "";
  let fail = true;
  const store = createLibraryStore(
    initial,
    async (_owner, _key, value) => {
      if (fail) throw Error("sin espacio");
      json = value;
    },
    () => {},
  );
  store.open("cuenta");
  const save = { ...initial, conversations: [local, base] };
  await assert.rejects(store.commit(save), /sin espacio/);
  assert.equal(store.current.current, initial);
  fail = false;
  await store.commit(save);
  const saved = JSON.parse(json);
  assert.equal(discoveries(saved, local, index).after?.stories, 2);
  assert.ok(!JSON.stringify(offlineRequest(saved)).includes("discoveries"));
  const next = trackDiscoveries(saved, {
    syncedAt: "2",
    people: [eva, luis, { ...eva, id: "other" }],
    conversations: [memory, base, { ...base, id: "other" }],
  });
  const result = discoveries(next, memory, index);
  assert.deepEqual(result.added, [luis]);
  assert.deepEqual(result.after, {
    stories: 2,
    people: 2,
    seconds: 75.5,
    doubts: 1,
    unknown: 0,
  });
  const retry = {
    ...memory,
    claims: [...memory.claims, { ...memory.claims[0], id: "retry" }],
    audioAvailable: false,
  };
  const again = trackDiscoveries(next, {
    ...next,
    syncedAt: "3",
    conversations: [retry, base],
  });
  assert.deepEqual(discoveries(again, retry, index).after, {
    ...result.after,
    seconds: 61.5,
  });
  assert.equal(discoveries(again, retry, new Map()).added.length, 0);
  assert.equal(trackDiscoveries(again, initial).discoveries, undefined);
});
