import {
  collection,
  filterCollection,
} from "../../mobile/src/lib/collection.ts";
import {
  organize,
  unrestricted,
} from "../../mobile/src/lib/memory-organization.ts";
import assert from "node:assert/strict";
import test from "node:test";
import type { Conversation, FamilyDocument } from "@raices/shared";
import { activity, canRetryJob } from "../../mobile/src/lib/activity.ts";

const local: Conversation = {
  id: "a",
  title: "Verano",
  createdAt: "2026-01-01",
  duration: 20,
  status: "local",
  error: null,
  summary: "",
  segments: [],
  events: [],
  claims: [],
  bookmarks: [],
};
const doc: FamilyDocument = {
  id: "a",
  title: "Diario",
  createdAt: "2026-01-02",
  status: "reading",
  kind: "other",
  fileName: "a.txt",
  mimeType: "text/plain",
  summary: "",
  text: "",
  error: null,
  personIds: [],
  claims: [],
  relationships: [],
  events: [],
};
test("cada trabajo aparece en un solo grupo y las subidas dejan de contar como pendientes", () => {
  const data = {
    people: [],
    conversations: [local, local, { ...local, id: "demo", demo: true }],
    documents: [doc, doc],
  };
  const initial = activity(data, new Set());
  assert.deepEqual(
    initial.pending.map((x) => x.key),
    ["audio:a"],
  );
  assert.deepEqual(
    initial.active.map((x) => x.key),
    ["document:a"],
  );
  const sending = activity(data, new Set(["a"]));
  assert.equal(sending.pending.length, 0);
  assert.deepEqual(
    sending.active.map((x) => x.key),
    ["document:a", "audio:a"],
  );
  assert.equal(sending.active[1].label, "Subiendo al servidor…");
});
test("una incidencia técnica se distingue de una decisión familiar y respeta el permiso de reintento", () => {
  const failed: Conversation = { ...local, status: "failed", canRetry: false };
  const completed: Conversation = {
    ...local,
    id: "b",
    status: "ready",
    pendingPeople: [{ id: "p", name: "Ana", aliases: [], candidateIds: [] }],
  };
  const rows = activity(
    {
      people: [],
      conversations: [failed, completed],
      documents: [{ ...doc, status: "failed" }],
    },
    new Set(),
  );
  assert.deepEqual(
    rows.failed.map((row) => canRetryJob(row.item)),
    [true, false],
  );
  assert.deepEqual(
    rows.done.map((row) => row.key),
    ["audio:b"],
  );
  assert.equal(canRetryJob(completed), false);
  assert.equal(canRetryJob({ ...failed, canRetry: true }), true);
  assert.equal(canRetryJob(doc), false);
});

test("Recuerdos separa tipos, favoritos y estados aunque coincidan los identificadores", () => {
  const entries = collection(
    {
      people: [],
      conversations: [local],
      documents: [
        {
          ...doc,
          kind: "Carta",
          mimeType: "image/png",
          text: "Jaén",
          personIds: ["p"],
        },
        { ...doc, id: "b", kind: "Objeto familiar", mimeType: "image/jpeg" },
        {
          ...doc,
          id: "c",
          kind: "Fotografía antigua",
          approximateDate: "hacia 1930",
        },
        { ...doc, id: "d", mimeType: "video/mp4" },
      ],
    },
    new Set(),
  );
  assert.deepEqual(entries.map((e) => e.kind).sort(), [
    "audio",
    "document",
    "object",
    "photo",
    "video",
  ]);
  const result = filterCollection(
    entries,
    "document",
    "pending",
    "jaen",
    { ...unrestricted, person: "p", favoritesOnly: true },
    new Set(["document:a"]),
    new Map(),
    () => false,
  );
  assert.equal(result.filter, "all");
  assert.equal(result.counts.active, 1);
  assert.deepEqual(
    result.list.map((e) => e.id),
    ["document:a"],
  );
  assert.equal(
    organize(entries, "none", new Map(), "", new Map())[0].memory.kind,
    "photo",
  );
  assert.equal(entries.find((e) => e.kind === "audio")?.id, "a");
});
