import { test } from "node:test";
import assert from "node:assert/strict";
import {
  documentAudit,
  type Library,
  type FamilyDocument,
  type Relationship,
} from "@raices/shared";
import { familyRoute, category } from "../../mobile/src/lib/family-route.ts";
const person = (id: string) => ({
  id,
  name: "Persona " + id,
  aliases: [],
  candidateIds: [],
});
const edge = (
  fromId: string,
  toId: string,
  type: string,
  claimId: string,
): Relationship => ({ id: fromId + toId, fromId, toId, type, claimId });
test("M3 · se prefiere la cadena respaldada y se conserva la dirección de cada paso", () => {
  const a = edge("b", "a", "madre adoptiva", "c"),
    b = edge("b", "c", "pareja", "d");
  const data = {
    people: ["a", "b", "c", "d"].map(person),
    referencePersonId: "a",
    relationships: [edge("a", "c", "hijastro", ""), a, b],
    conversations: [
      {
        id: "rec",
        status: "ready",
        evidenceLinks: [a],
        segments: [{ id: "s", text: "B es madre adoptiva de A." }],
        claims: [
          {
            id: "c",
            segmentId: "s",
            quote: "B es madre adoptiva de A.",
            certainty: "confirmed",
          },
        ],
      },
    ],
    documents: [
      {
        id: "doc",
        status: "ready",
        text: "B y C son pareja.",
        relationships: [b],
        claims: [
          {
            id: "d",
            quote: "B y C son pareja.",
            certainty: "confirmed",
            passages: [{ page: 4, zone: "Pie", quote: "B y C son pareja." }],
          },
        ],
      },
    ],
  } as unknown as Library;
  const before = structuredClone(data);
  const route = familyRoute(data, "a", "c");
  assert.deepEqual(
    route.map((s) => s.kind),
    ["Adopción", "Pareja"],
  );
  assert.equal(route[0].link.fromId, "b");
  assert.equal(route[0].sources[0].segment, "s");
  assert.deepEqual(route[1].sources[0].locations, ["Pág. 4 · Pie"]);
  assert.deepEqual(
    familyRoute(data, "c", "a").map((s) => s.to),
    ["b", "a"],
  );
  assert.deepEqual(familyRoute(data, "c", "d"), []);
  assert.deepEqual(data, before);
  data.documents![0].claims[0].certainty = "contradictory";
  const manual = familyRoute(data, "a", "c")[0];
  assert.equal(manual.kind, "Afinidad");
  assert.equal(manual.supported, false);
  assert.equal(category("expareja"), "Pareja anterior");
  assert.equal(category("hijo"), "Filiación");
  data.relationships = [a, b];
  data.conversations = [];
  assert.ok(familyRoute(data, "a", "c").every((s) => !s.supported));
});
test("M3 · 76 detecciones y 51 vínculos conservan su motivo al repetir la revisión", () => {
  const people = Array.from({ length: 76 }, (_, i) => person(String(i)));
  const claims = Array.from({ length: 16 }, (_, i) => ({
    id: "c" + i,
    certainty: "pending",
    quote: "Texto",
    personId: i < 4 ? String(52 + i) : null,
  }));
  const relationships = Array.from({ length: 51 }, (_, i) =>
    edge(String(i), String(i + 1), "hijo", "c" + (i % 16)),
  );
  const doc = {
    people,
    claims,
    relationships,
    events: [],
    text: "Texto",
  } as unknown as FamilyDocument;
  const before = structuredClone(doc);
  const audit = documentAudit(doc, [], []);
  const all = [...audit.persons, ...audit.relations];
  assert.equal(new Set(all.map((r) => r.code)).size, 127);
  assert.equal(audit.persons.filter((p) => !p.claimIds.length).length, 20);
  assert.ok(all.every((r) => r.reason && r.status !== "incorporated"));
  assert.deepEqual(documentAudit(doc, [], []), audit);
  assert.deepEqual(doc, before);
});
